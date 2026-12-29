// The painted land and people: read, rendered when missing, kept up to date (renderer/, draw/vista.js).
import { appHome, exec, readTextFile } from "herdr";
import { setWilds } from "../draw/cinders.js";
import { whoIsWho } from "../draw/help.js";
import { hasCrew, setCrew, undrawn } from "../draw/people.js";
import { declineRenderer, fetchRenderer, rendererOffer } from "./renderer.js";
import * as G from "../model/geo.js";
import { sceneOf } from "../model/scene.js";

const LAND = "data/vigil/land/",
  BAKER = "/data/vigil/bin/vigil-bake",
  BAKE_MS = 180000,
  A_FEW = 5; // the rendered land, and what renders it (renderer/)

// Methods of the map (../main.js).
export const landscape = {
  // The land drawn last time, at once; then whether it still fits.
  openLand(cx) {
    cx.spawn(async (cx) => {
      const read = async (f) => {
        try {
          return JSON.parse(await readTextFile(`${appHome()}/${LAND}${f}`));
        } catch {
          return null;
        }
      }; // none yet: the first bake writes them
      const scene = await read("scene.json"),
        man = await read("land.json");
      setCrew(LAND, await read("crew.json"));
      setWilds(LAND, await read("wilds.json"));
      for (const c of scene?.cells || []) if (c.clear) this.cleared.add(G.key(c.q, c.r));
      if (man?.wild && Math.abs(man.tilt - G.TILT) < 1e-4) this.land = { dir: LAND, man };
      this.landBusy = false;
      const file = await rendererOffer(appHome() + BAKER);
      this.offer = file && { file };
      this.survey(cx);
      this.redraw(cx);
      await this.muster(cx);
    });
  },

  // The person's yes to the renderer: fetched, then everything is painted. A no is remembered for this version of it.
  paintIt(cx) {
    const { file } = this.offer;
    this.offer = { file, busy: true };
    this.redraw(cx);
    cx.spawn(async (cx) => {
      try {
        await fetchRenderer(appHome() + BAKER, file);
        this.offer = null;
      } catch (e) {
        this.offer = { file, why: String(e?.message || e) };
      }
      if (!this.offer) {
        this.landText = null;
        this.mustered = null;
        this.survey(cx);
        this.muster(cx);
      }
      this.redraw(cx);
    });
  },

  stayFlat(cx) {
    declineRenderer(this.offer.file);
    this.offer = null;
    this.redraw(cx);
  },

  // The people (people.js): the baker renders those on the map who were never seen before, a few at a time, so
  // they turn up one after the other. What it could not render is asked again only when somebody else is missing.
  async muster(cx) {
    if (this.mustering || !this.model) return;
    this.mustering = true;
    const wanted = () => undrawn([...this.model.ents, ...(this.showHelp ? whoIsWho(this.alone) : [])]).sort();
    for (let who = wanted(); (!hasCrew() || who.length) && this.mustered !== who.join(" "); who = wanted()) {
      this.mustered = who.join(" ");
      try {
        const r = await exec(
          "/bin/sh",
          [
            "-c",
            'baker=$1; shift; exec nice -n 10 "$baker" crew "$@"',
            "sh",
            appHome() + BAKER,
            `${appHome()}/${LAND}`,
            ...who.slice(0, A_FEW),
          ],
          { timeout: BAKE_MS },
        );
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
        setCrew(LAND, JSON.parse(await readTextFile(`${appHome()}/${LAND}crew.json`)));
        this.redraw(cx);
      } catch (e) {
        console.log("vigil: the crew was not rendered: " + String(e?.message || e));
      }
    }
    this.mustering = false;
  },

  // The monsters (draw/cinders.js), the same way, once there are tickets to show.
  async hatch(cx) {
    if (this.hatched || !this.model || !this.model.wilds) return;
    this.hatched = true;
    try {
      const r = await exec(
        "/bin/sh",
        ["-c", 'exec nice -n 10 "$1" wilds "$2"', "sh", appHome() + BAKER, `${appHome()}/${LAND}`],
        { timeout: BAKE_MS },
      );
      if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
      setWilds(LAND, JSON.parse(await readTextFile(`${appHome()}/${LAND}wilds.json`)));
      this.redraw(cx);
    } catch (e) {
      console.log("vigil: the monsters were not rendered: " + String(e?.message || e));
    }
  },

  // The map's shape or its settlements changed: render what is new, in the background, and swap it in. One
  // bake at a time; a change meanwhile is seen at the next snapshot. A bake that fails is said once and tried
  // again only when the map changes: until one succeeds the flat hexes stand in.
  survey(cx) {
    if (!cx || !this.model || this.landBusy) return;
    for (const e of this.model.ents) this.cleared.add(G.key(e.cell.q, e.cell.r));
    const text = JSON.stringify(sceneOf(this.model, this.cleared));
    if (text === this.landText) return;
    this.landText = text;
    this.landBusy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec(
          "/bin/sh",
          [
            "-c",
            'mkdir -p "$1" && printf "%s" "$2" > "$1/scene.json" && exec nice -n 10 "$3" "$1/scene.json" "$1"',
            "sh",
            `${appHome()}/${LAND}`,
            text,
            appHome() + BAKER,
          ],
          { timeout: BAKE_MS },
        );
        if (r.code !== 0) throw new Error((r.stderr || "").trim().split("\n").pop() || `vigil-bake exited ${r.code}`);
        const man = JSON.parse(await readTextFile(`${appHome()}/${LAND}land.json`));
        this.landWas = this.land && { man: this.land.man, until: Date.now() + 4000 }; // the old pictures stay below while the new ones are read
        this.land = { dir: LAND, man };
      } catch (e) {
        const why = String(e?.message || e);
        console.log("vigil: the land was not rendered: " + why);
        if (!this.land && !this.alone && !this.offer)
          this.say("The land could not be rendered (README: build the renderer): " + why, "bad", cx);
      }
      this.landBusy = false;
      this.redraw(cx);
    });
  },
};
