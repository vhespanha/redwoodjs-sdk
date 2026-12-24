"use server";

export default async function countDown(from: number): Promise<string> {
  return from === 0 ? "async default" : countDown(from - 1);
}
