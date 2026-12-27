/** A prompt or a way of working that went well, kept for everyone. */
export type Tip = {
  id: string;
  title: string;
  text: string;
  at: number;
  author: { id: string; name: string };
  /** How many people found it useful, and whether the caller did. */
  useful: number;
  usefulToMe: boolean;
};

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word has to be there, with or without accents. */
export const searchTips = (tips: Tip[], query: string) => {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return tips.filter(({ title, text, author }) => {
    const all = plain(`${title} ${text} ${author.name}`);
    return words.every((word) => all.includes(word));
  });
};
