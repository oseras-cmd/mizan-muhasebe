/**
 * Bulut yedeği — GitHub Gist üzerinde tek bir JSON yedeği tutar.
 *
 * Neden Gist? Sunucu kurulumu gerekmez; kullanıcı yalnızca `gist` yetkili bir
 * kişisel erişim belirteci (PAT) oluşturur. Belirteç yalnızca bu tarayıcının
 * localStorage'ında kalır ve hiçbir yere gönderilmez (yalnızca api.github.com).
 */

const CONFIG_KEY = "mizan-cloud-config";
const FILE_NAME = "mizan-yedek.json";

export interface CloudConfig {
  token: string;
  /** İlk yüklemeden sonra oluşan gist kimliği */
  gistId?: string;
  /** Son başarılı yükleme (ISO) */
  lastSyncAt?: string;
  /** Son yüklemedeki dosya boyutu (bayt) */
  lastSize?: number;
}

export function getCloudConfig(): CloudConfig | null {
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudConfig;
    return typeof parsed?.token === "string" && parsed.token ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCloudConfig(config: CloudConfig) {
  window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export function clearCloudConfig() {
  window.localStorage.removeItem(CONFIG_KEY);
}

async function github(
  path: string,
  token: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new Error("Buluta ulaşılamadı. İnternet bağlantınızı kontrol edin.");
  }

  if (response.status === 401) {
    throw new Error("Belirteç geçersiz veya süresi dolmuş. Yeni bir belirteç girin.");
  }
  if (response.status === 403) {
    throw new Error("GitHub isteği reddetti. Belirteçte `gist` yetkisi olduğundan emin olun.");
  }
  if (response.status === 404) {
    const error = new Error("Bulut yedeği bulunamadı.");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { message?: string };
      detail = body.message ? ` — ${body.message}` : "";
    } catch {
      // gövde JSON değil
    }
    throw new Error(`Bulut isteği başarısız (${response.status})${detail}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

/** Belirteci doğrular ve GitHub kullanıcı adını döndürür. */
export async function testCloudToken(token: string): Promise<string> {
  const user = await github("/user", token);
  return typeof user.login === "string" ? user.login : "GitHub kullanıcısı";
}

export interface UploadResult {
  gistId: string;
  url: string;
  size: number;
}

/** Yedeği buluta yükler (varsa mevcut gist güncellenir). */
export async function uploadCloudBackup(json: string): Promise<UploadResult> {
  const config = getCloudConfig();
  if (!config) throw new Error("Önce bulut belirtecini kaydedin.");
  const body = JSON.stringify({
    description: "Mizan muhasebe yedeği",
    public: false,
    files: { [FILE_NAME]: { content: json } },
  });

  let gist: Record<string, unknown>;
  if (config.gistId) {
    try {
      gist = await github(`/gists/${config.gistId}`, config.token, {
        method: "PATCH",
        body,
      });
    } catch (error) {
      if ((error as Error & { status?: number }).status !== 404) throw error;
      gist = await github("/gists", config.token, { method: "POST", body });
    }
  } else {
    gist = await github("/gists", config.token, { method: "POST", body });
  }

  const gistId = typeof gist.id === "string" ? gist.id : config.gistId;
  if (!gistId) throw new Error("Bulut yedeği kimliği alınamadı.");
  const size = new Blob([json]).size;
  saveCloudConfig({
    ...config,
    gistId,
    lastSyncAt: new Date().toISOString(),
    lastSize: size,
  });
  return {
    gistId,
    url: typeof gist.html_url === "string" ? gist.html_url : `https://gist.github.com/${gistId}`,
    size,
  };
}

/** Yeni cihazda gist kimliği yoksa kullanıcının gistleri arasından yedeği bulur. */
async function findBackupGistId(token: string): Promise<string> {
  const list = (await github("/gists?per_page=100", token)) as unknown as Array<{
    id?: string;
    files?: Record<string, unknown>;
  }>;
  const found = Array.isArray(list)
    ? list.find((gist) => gist.files && FILE_NAME in gist.files)
    : undefined;
  if (!found?.id) {
    throw new Error("Bulut yedeği bulunamadı. Önce bir cihazdan yedek yükleyin.");
  }
  return found.id;
}

/** Buluttaki yedeği indirir. */
export async function downloadCloudBackup(): Promise<string> {
  const config = getCloudConfig();
  if (!config) throw new Error("Önce bulut belirtecini kaydedin.");
  const gistId = config.gistId ?? (await findBackupGistId(config.token));
  if (!config.gistId) saveCloudConfig({ ...config, gistId });
  const gist = await github(`/gists/${gistId}`, config.token);
  const files = (gist.files ?? {}) as Record<string, { content?: string; truncated?: boolean }>;
  const file = files[FILE_NAME] ?? Object.values(files)[0];
  if (!file?.content) throw new Error("Bulut yedeğinde dosya içeriği yok.");
  if (file.truncated) throw new Error("Bulut yedeği çok büyük — indirilemedi.");
  return file.content;
}
