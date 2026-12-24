"use client";

import { save } from "./save";

export function SaveButton() {
  return (
    <button id="save" onClick={() => void save()}>
      Save
    </button>
  );
}
