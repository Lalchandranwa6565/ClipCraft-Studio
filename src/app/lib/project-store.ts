export type SavedMedia = {
  name: string;
  kind: "image" | "video";
  blob: Blob;
};

export type ProjectRecord = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  duration: number;
  ratio: "9:16" | "16:9" | "1:1";
  mode: "device" | "slideshow" | "avatar";
  activeTemplate: number;
  primary: string;
  accent: string;
  font: string;
  captions: boolean;
  headline: string;
  body: string;
  cta: string;
  voiceScript: string;
  voiceStyle: string;
  voiceProvider: string;
  voiceoverBlob?: Blob;
  voiceoverDuration: number;
  musicTrack: string;
  musicVolume: number;
  audioDucking?: boolean;
  avatarProvider?: "heygen" | "tavus";
  avatarId?: string;
  avatarScript?: string;
  media: SavedMedia[];
  logoBlob?: Blob;
  videoBlob: Blob;
  videoMime: string;
};

const DATABASE_NAME = "clipcraft-studio";
const STORE_NAME = "projects";
const DATABASE_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Could not open local video storage."));
  });
}

export async function saveProject(project: ProjectRecord): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(project);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error("Could not save this video to local project history."));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error("Local project storage is full or unavailable."));
    };
  });
}

export async function getProjects(): Promise<ProjectRecord[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      database.close();
      const projects = request.result as ProjectRecord[];
      resolve(projects.sort((first, second) => second.updatedAt.localeCompare(first.updatedAt)));
    };
    request.onerror = () => {
      database.close();
      reject(new Error("Could not load local project history."));
    };
  });
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => {
      database.close();
      resolve((request.result as ProjectRecord | undefined) ?? null);
    };
    request.onerror = () => {
      database.close();
      reject(new Error("Could not open this saved project."));
    };
  });
}

export async function deleteProject(id: string): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(new Error("Could not delete this project from local history."));
    };
    transaction.onabort = () => {
      database.close();
      reject(new Error("Could not delete this project from local history."));
    };
  });
}
