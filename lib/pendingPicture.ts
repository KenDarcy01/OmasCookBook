// A dish picture still being made when a recipe is saved. The Add page hands the running request
// over to the recipe page, which puts the picture on the recipe when it's ready, so nobody waits.
const pending = new Map<string, Promise<string | null>>();

export function handOverPicture(slug: string, picture: Promise<string | null>) {
  pending.set(slug, picture);
}

export function takePendingPicture(slug: string): Promise<string | null> | undefined {
  const p = pending.get(slug);
  pending.delete(slug);
  return p;
}
