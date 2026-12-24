import type { Desk } from '../sim/changes.ts';
import { fakeDesk } from './fake-desk.ts';
/** Screens import this and nothing else. Person A will swap the fake for the real one here. */
export const desk: Desk = fakeDesk();
