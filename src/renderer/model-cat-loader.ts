// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Loads the trial 3D cat's data the first time it is wanted. It ships as a
// script because the pages' content security policy allows no fetches.

import { modelCatAsset, parseModelCat, useModelCatAsset } from "../domain/model-cat-asset";

export const MODEL_CAT_SCRIPT = "../model-cat/data.js";

declare global {
  // Base64 of the packed model, set by the data script.
  // eslint-disable-next-line no-var
  var followmeowModelCat: string | undefined;
}

const loads = new WeakMap<Document, Promise<boolean>>();

export function loadModelCat(document: Document): Promise<boolean> {
  if (modelCatAsset() !== null) {
    return Promise.resolve(true);
  }
  let load = loads.get(document);
  if (load === undefined) {
    load = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = MODEL_CAT_SCRIPT;
      script.addEventListener("load", () => {
        const data = globalThis.followmeowModelCat;
        globalThis.followmeowModelCat = undefined;
        script.remove();
        try {
          const binary = atob(data ?? "");
          const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
          useModelCatAsset(parseModelCat(bytes));
          resolve(true);
        } catch {
          console.error("[followmeow] model-cat-invalid");
          resolve(false);
        }
      });
      script.addEventListener("error", () => {
        console.error("[followmeow] model-cat-missing");
        resolve(false);
      });
      document.head.append(script);
    });
    loads.set(document, load);
  }
  return load;
}
