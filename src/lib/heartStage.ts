/** The heart on the page, for the assistant: set by the page that shows one it may move, null everywhere else. */
export interface HeartStage {
  /** Case Studio: a case, an ECG and the walls are here too. The Heart Explorer has only the heart. */
  cases: boolean;
  /** Selects a structure and turns to it; null shows the whole heart. */
  show(id: string | null): void;
  beat(on: boolean): void;
  flow(on: boolean): void;
  /** Blood flow is shown by opening the heart (the chat page). Elsewhere it is drawn on the heart as it stands. */
  opens?: boolean;
  /** On a phone, scrolls the heart above the assistant's sheet. */
  reveal(): void;
}
export const heartStage: { current: HeartStage | null } = { current: null };
