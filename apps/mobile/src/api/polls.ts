import { pollBoard, type PollChange } from "@tripsee/shared";
import { apiFetch } from "./client";

const path = (shareId: string) => `/sharing/${shareId}/polls`;
export const pollApi = {
  get: (shareId: string) => apiFetch(path(shareId)).then(data => pollBoard.parse(data)),
  change: (shareId: string, change: PollChange) =>
    apiFetch(path(shareId), { method: "POST", body: change }).then(data => pollBoard.parse(data)),
};
