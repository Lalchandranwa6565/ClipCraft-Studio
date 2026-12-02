import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc } from "firebase/firestore";
import { deleteObject, getBlob, ref, uploadBytes } from "firebase/storage";
import type { ProjectRecord } from "./project-store";
import { firebaseAuth, firestore, firebaseStorage } from "./firebase-client";

type CloudMedia = { name: string; kind: "image" | "video"; path: string };
export type CloudProject = Omit<ProjectRecord, "videoBlob" | "media" | "logoBlob" | "voiceoverBlob"> & {
  videoPath: string;
  mediaFiles: CloudMedia[];
  logoPath?: string;
  voiceoverPath?: string;
};

function assertCloudReady(uid: string) {
  if (!firestore || !firebaseStorage || !firebaseAuth?.currentUser || firebaseAuth.currentUser.uid !== uid) {
    throw new Error("Sign in to sync project history.");
  }
}

async function upload(uid: string, path: string, blob: Blob) {
  if (!firebaseStorage) throw new Error("Firebase Storage is not configured.");
  const fileRef = ref(firebaseStorage, `users/${uid}/projects/${path}`);
  await uploadBytes(fileRef, blob, { contentType: blob.type || "application/octet-stream" });
  return fileRef.fullPath;
}

export async function saveCloudProject(uid: string, project: ProjectRecord) {
  assertCloudReady(uid);
  const projectPath = `users/${uid}/projects/${project.id}`;
  const [videoPath, mediaFiles, logoPath, voiceoverPath] = await Promise.all([
    upload(uid, `${project.id}/video`, project.videoBlob),
    Promise.all(project.media.map(async (media, index) => ({
      name: media.name,
      kind: media.kind,
      path: await upload(uid, `${project.id}/media-${index}`, media.blob),
    }))),
    project.logoBlob ? upload(uid, `${project.id}/logo`, project.logoBlob) : undefined,
    project.voiceoverBlob ? upload(uid, `${project.id}/voiceover`, project.voiceoverBlob) : undefined,
  ]);
  if (!firestore) throw new Error("Firestore is not configured.");
  const metadata = Object.fromEntries(
    Object.entries(project).filter(([key]) => !["videoBlob", "media", "logoBlob", "voiceoverBlob"].includes(key)),
  ) as Omit<ProjectRecord, "videoBlob" | "media" | "logoBlob" | "voiceoverBlob">;
  const firestoreMetadata = Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined));
  await setDoc(doc(firestore, projectPath), {
    ...firestoreMetadata,
    videoPath,
    mediaFiles,
    logoPath: logoPath ?? null,
    voiceoverPath: voiceoverPath ?? null,
    syncedAt: serverTimestamp(),
  });
  return { ...metadata, videoPath, mediaFiles, logoPath, voiceoverPath } as CloudProject;
}

export async function listCloudProjects(uid: string): Promise<CloudProject[]> {
  assertCloudReady(uid);
  if (!firestore) throw new Error("Firestore is not configured.");
  const projectQuery = query(collection(firestore, "users", uid, "projects"), orderBy("syncedAt", "desc"));
  const snapshot = await getDocs(projectQuery);
  return snapshot.docs.map((entry) => entry.data() as CloudProject);
}

export async function getCloudVideoBlob(path: string) {
  if (!firebaseStorage) throw new Error("Firebase Storage is not configured.");
  return getBlob(ref(firebaseStorage, path));
}

export async function restoreCloudProject(uid: string, id: string): Promise<ProjectRecord> {
  assertCloudReady(uid);
  if (!firestore || !firebaseStorage) throw new Error("Firebase project storage is not configured.");
  const projectRef = doc(firestore, "users", uid, "projects", id);
  const snapshot = await getDoc(projectRef);
  if (!snapshot.exists()) throw new Error("This cloud project could not be found.");
  const cloud = snapshot.data() as CloudProject;
  const download = (path: string) => getBlob(ref(firebaseStorage!, path));
  const [videoBlob, media, logoBlob, voiceoverBlob] = await Promise.all([
    download(cloud.videoPath),
    Promise.all(cloud.mediaFiles.map(async (item) => ({ name: item.name, kind: item.kind, blob: await download(item.path) }))),
    cloud.logoPath ? download(cloud.logoPath) : undefined,
    cloud.voiceoverPath ? download(cloud.voiceoverPath) : undefined,
  ]);
  const metadata = Object.fromEntries(
    Object.entries(cloud).filter(([key]) => !["videoPath", "mediaFiles", "logoPath", "voiceoverPath"].includes(key)),
  ) as Omit<CloudProject, "videoPath" | "mediaFiles" | "logoPath" | "voiceoverPath">;
  return { ...metadata, videoBlob, media, logoBlob, voiceoverBlob } as ProjectRecord;
}

export async function deleteCloudProject(uid: string, project: CloudProject) {
  assertCloudReady(uid);
  if (!firestore || !firebaseStorage) throw new Error("Firebase project storage is not configured.");
  const paths = [project.videoPath, project.logoPath, project.voiceoverPath, ...project.mediaFiles.map((item) => item.path)].filter(
    (path): path is string => !!path,
  );
  await Promise.all(paths.map((path) => deleteObject(ref(firebaseStorage!, path))));
  await deleteDoc(doc(firestore, "users", uid, "projects", project.id));
}
