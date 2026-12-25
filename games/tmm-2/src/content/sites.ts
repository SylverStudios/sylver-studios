import { array, object, optional, parse, picklist, string, number } from "valibot";
import type { PropertyId } from "../economy/balance.ts";
import { ERAS } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import json from "./sites.json";

interface Spot {
  x: number;
  y: number;
}

/** Somewhere one of his properties really was, or he really was. */
export interface Site extends Spot {
  name: string;
  state: string;
  /** For something that happened once. */
  year?: string | undefined;
  /** Open from the start, unless given. */
  opens?: EraId | undefined;
  source: string;
}

const site = object({
  name: string(),
  state: string(),
  x: number(),
  y: number(),
  year: optional(string()),
  opens: optional(picklist(ERAS.map(({ id }) => id))),
  source: string(),
});

const listed = (id: PropertyId): ReadonlyArray<Site> => parse(array(site), json[id]);

/** Where each property goes, in the order it gets there. Positions are pixels of the map art. */
export const SITES: Readonly<Record<PropertyId, ReadonlyArray<Site>>> = {
  tenement: listed("tenement"),
  "grand-hyatt": listed("grand-hyatt"),
  casino: listed("casino"),
  shuttle: listed("shuttle"),
  golf: listed("golf"),
  licensed: listed("licensed"),
  chicago: listed("chicago"),
  "dc-hotel": listed("dc-hotel"),
  wall: listed("wall"),
  rally: listed("rally"),
  "mar-a-lago": listed("mar-a-lago"),
  "truth-social": listed("truth-social"),
  "gold-card": listed("gold-card"),
  ballroom: listed("ballroom"),
};

/**
 * Where each property's picture stands, bottom middle. The crowded ones stand at sea, down the edge
 * of the table, so that every state in the Northeast can be seen and pressed.
 */
export const PINS: Readonly<Record<PropertyId, Spot>> = {
  tenement: { x: 190, y: 74 },
  "grand-hyatt": { x: 222, y: 31 },
  casino: { x: 250, y: 82 },
  shuttle: { x: 257, y: 48 },
  golf: { x: 32, y: 96 },
  licensed: { x: 92, y: 146 },
  chicago: { x: 168, y: 58 },
  "dc-hotel": { x: 231, y: 104 },
  wall: { x: 73, y: 117 },
  rally: { x: 180, y: 104 },
  "mar-a-lago": { x: 226, y: 162 },
  "truth-social": { x: 197, y: 147 },
  "gold-card": { x: 247, y: 152 },
  ballroom: { x: 249, y: 118 },
};
