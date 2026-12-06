import { statuses, type ApprovalStatus } from "./scene-registry";

export type ApprovalEntry = { version: number; status: ApprovalStatus };
const changeEvent = "balans-motion-approval";

export function approvalKey(userId: string, id: string, version: number) {
  return `balans:motion-lab:${userId}:${id}:v${version}`;
}

export function readApproval(key: string, fallback: ApprovalStatus): ApprovalStatus {
  try {
    const current = window.localStorage.getItem(key);
    return statuses.find((status) => status === current) ?? fallback;
  } catch { return fallback; }
}

export function writeApproval(key: string, status: string) {
  if (!statuses.some((choice) => choice === status)) throw new Error("Неизвестный статус.");
  window.localStorage.setItem(key, status);
  window.dispatchEvent(new Event(changeEvent));
}

export function subscribeApprovals(callback: () => void) {
  window.addEventListener(changeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}
