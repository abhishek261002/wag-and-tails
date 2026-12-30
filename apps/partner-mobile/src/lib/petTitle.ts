/** "Bruno · Dog · Golden Retriever", saying a word once when the pet's name is the same as its breed. */
export const petTitle = (...parts: (string | null | undefined)[]) => [...new Set(parts.map((p) => p?.trim()).filter(Boolean))].join(' · ');
