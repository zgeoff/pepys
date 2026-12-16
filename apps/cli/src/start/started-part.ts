// One part of a deployment. `stop` says whether the part stopped cleanly. `ended` settles with a
// line when the part ends on its own, and is absent for a part that runs in this process.
export interface StartedPart {
  name: string;
  stop: () => Promise<boolean>;
  ended?: Promise<string>;
}
