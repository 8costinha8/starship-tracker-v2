// The core's cfg for the browser: the same four config files the checker loads with loadConfig().
import { makeCfg } from "../core/config.mjs";
import steps from "../../config/steps.json";
import places from "../../config/places.json";
import sources from "../../config/sources.json";
import words from "../../config/words.json";
import cards from "../../config/cards.json";

export const cfg = makeCfg({ steps, places, sources, words, cards });
