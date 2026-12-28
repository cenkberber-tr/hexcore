// Dragging a friend from the social panel onto the lobby invites them, as in the client.
// The row puts this type on the drag; the lobby accepts drops that carry it.
export const FRIEND_DRAG_TYPE = "application/x-hexcore-friend";

export interface DraggedFriend {
  summonerId: number;
  name: string;
}

export function readDraggedFriend(data: DataTransfer): DraggedFriend | null {
  try {
    const v = JSON.parse(data.getData(FRIEND_DRAG_TYPE)) as DraggedFriend;
    return typeof v?.summonerId === "number" && v.summonerId > 0 ? v : null;
  } catch {
    return null;
  }
}

/** On every friend's row: a folder takes it, and the friend moves there. */
export const FRIEND_MOVE_TYPE = "application/x-hexcore-friend-move";
