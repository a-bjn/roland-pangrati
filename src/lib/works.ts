import story from "./story.json";

/**
 * The hang: which works are shown, in walking order, and where each one is in
 * the room. Titles, techniques and poems come from rolandpangrati.com.
 */
export type Work = {
  id: string;
  title: string;
  /** Missing for the portrait photograph, which is shown but not painted. */
  year?: number;
  technique: string;
  /** Dimensions as published by the artist. */
  size?: string;
  /** Pixels of the web image. */
  width: number;
  height: number;
  /** Real height in metres; the width follows from the image. */
  metres: number;
  /** Folding-screen panels; 1 for a canvas. Screens stand on a plinth. */
  panels: number;
  alt: string;
  /** Where it is: which side it faces from, and how deep into the hall. */
  wall: "entrance" | "left" | "right" | "end";
  z: number;
  text?: string;
  poem?: string;
  /** A hanging scroll with a chapter of the painter's life written on it. */
  scroll?: boolean;
};

const SCREEN = "Colours on paper, gold, silver and copper";
const CANVAS = "Acrylic on canvas, gold and silver";

const paintings: Work[] = [
  {
    id: "found", title: "I Found It!", year: 2019, technique: `Four-fold screen. ${SCREEN}`, size: "167 x 248 cm",
    width: 1791, height: 1200, metres: 1.67, panels: 4, wall: "entrance", z: 0,
    alt: "Four-panel folding screen: a gold moon over a lapis blue mountain, with silver and copper clouds",
  },
  {
    id: "portrait", title: "The painter", technique: "Born in Galati, Romania, in 1974. Studied Urban Decorative Art at the University of Art, Bucharest, 1994 to 1999.",
    width: 600, height: 600, metres: 0.72, panels: 1, wall: "right", z: -4,
    text: "He works between two traditions: mural painting, studied in Bucharest, and Nihonga, the Japanese way of painting with ground minerals, learned in Tokyo.",
    alt: "Portrait photograph of Roland Pangrati",
  },
  {
    id: "visionary", title: "The Visionary Knowledge", year: 2015, technique: "Oil on canvas", size: "100 x 120 cm",
    width: 1800, height: 1329, metres: 1, panels: 1, wall: "right", z: -10.5,
    alt: "Oil painting of a crouching figure seen from behind, facing a rearing horse",
  },
  {
    id: "promise", title: "Promise for Tomorrow", year: 2019, technique: `Two-fold screen. ${SCREEN}`, size: "167 x 124 cm",
    width: 894, height: 1200, metres: 1.67, panels: 2, wall: "right", z: -18,
    poem: "Looking up at the sky at sunset, I look back on today. I find myself not living alone.",
    alt: "Two-panel folding screen: a copper moon crossed by silver clouds above dark hills",
  },
  {
    id: "compass", title: "Compass of the Mind", year: 2019, technique: `Four-fold screen. ${SCREEN}`, size: "167 x 248 cm",
    width: 1791, height: 1200, metres: 1.67, panels: 4, wall: "left", z: -27,
    poem: "Your light makes me feel kind. And you guide the compass of my mind in the right direction.",
    alt: "Four-panel folding screen: a dark moon setting behind blue mountains outlined in silver",
  },
  {
    id: "connection", title: "Connection of Resonance", year: 2019, technique: `Pair of six-fold screens. ${SCREEN}`, size: "167 x 372 cm",
    width: 4096, height: 912, metres: 1.67, panels: 12, wall: "left", z: -39,
    poem: "We are not living alone. We live while being connected.",
    alt: "Twelve-panel pair of folding screens: a rising sun, silver mountains and a dark cosmic tea bowl",
  },
  {
    id: "withme", title: "Since you are with me", year: 2019, technique: CANVAS, size: "110 x 200 cm",
    width: 957, height: 1500, metres: 2, panels: 1, wall: "right", z: -45.5,
    poem: "No matter if I am sad, I look at you and my heart will be calm.",
    alt: "A full gold moon over violet night hills scattered with stars",
  },
  {
    id: "chance", title: "Every Day is A Chance!", year: 2019, technique: CANVAS, size: "200 x 200 cm",
    width: 1189, height: 1400, metres: 2, panels: 1, wall: "right", z: -52,
    poem: "No matter how bad things happened today, another day will come tomorrow.",
    alt: "A dark green sun rising from mist over a sea drawn in gold",
  },
  {
    id: "voice", title: "Listen The Voice From Your Mind!", year: 2019, technique: CANVAS, size: "200 x 200 cm",
    width: 1300, height: 1259, metres: 2, panels: 1, wall: "left", z: -55.7,
    poem: "Please listen to voice from your mind. What do you really hope?",
    alt: "White surf breaking under red skies crossed by silver bands",
  },
  {
    id: "monolith", title: "The Equation of the Monolith", year: 2019, technique: CANVAS, size: "200 x 200 cm",
    width: 1112, height: 1400, metres: 2, panels: 1, wall: "left", z: -62.5,
    poem: "And I want to believe that I progressed one step as human.",
    alt: "A copper-veined cliff in front of a pale blue eclipse",
  },
  {
    id: "sun", title: "Stay the Sun in My Mind", year: 2019, technique: `Six-fold screen. ${SCREEN}`, size: "167 x 372 cm",
    width: 2400, height: 1072, metres: 1.67, panels: 6, wall: "end", z: -76,
    poem: "I always have the sun in my mind and want to live brightly in the boundaries of my life.",
    alt: "Six-panel folding screen: a blazing gold sun around a dark core, over a copper earth",
  },
];

/** The painter's life, from interviews and exhibition notes published between 2019 and 2026. */
const scrolls: Work[] = story.map(({ id, title, text, wall, z }) => ({
  id, title, text, z, scroll: true, wall: wall as Work["wall"], technique: "", alt: "",
  width: 1200, height: 1776, metres: 1.7, panels: 1,
}));

/** Everything on show, in the order the visitor reaches it. */
export const works = [...paintings, ...scrolls].sort((a, b) => b.z - a.z);
