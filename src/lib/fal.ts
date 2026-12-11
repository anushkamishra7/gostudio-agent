import "server-only";
import { createFalClient } from "@fal-ai/client";

// Server-only: the key (FAL_KEY, or FAL_KEY_ID + FAL_KEY_SECRET) must never reach the browser.
export const falClient = createFalClient();
export const agent = falClient.agent;
