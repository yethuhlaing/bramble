/**
 * The sample stories shown on the landing page.
 *
 * Every media field is nullable. While it is null the component draws a
 * placeholder from the kid cutouts; drop a real file into `public/samples`
 * and point the field at it, and the placeholder goes away. Nothing else
 * on the page has to change.
 */
export type SampleFilm = {
    /** `/samples/<name>.mp4`, or null for the poster placeholder. */
    src: string | null;
    /** `/samples/<name>-poster.jpg`, or null to draw one from the cutout. */
    poster: string | null;
    /** Copy, not data: "3:48". */
    duration: string;
};

export type SamplePage = {
    /** `/samples/<name>-p3.png`, or null for a drawn page. */
    src: string | null;
    /** The line of story on the page, shown on the placeholder only. */
    text: string;
    number: number;
};

export type SampleStory = {
    title: string;
    /** "Mila, 5" — the hero as a parent would say it. */
    child: string;
    /** What the parent said, in a line. */
    situation: string;
    /** 1–9: which kid cutout stands in for the illustrations. */
    kid: number;
    pages: number;
    /** `/samples/<name>.pdf`, or null to send the click to the Home. */
    pdf: string | null;
    film: SampleFilm;
    spread: [SamplePage, SamplePage];
};

/** The story the showcase opens on: a film on the left, a spread on the right. */
export const FEATURED: SampleStory = {
    title: "Mila and the Climbing Frame",
    child: "Mila, 5",
    situation: "Starting a new school on Monday",
    kid: 8,
    pages: 10,
    pdf: null,
    film: { src: null, poster: null, duration: "3:48" },
    spread: [
        {
            src: null,
            text: "On Monday the gate was very tall, and Mila held Dad’s hand a little tighter.",
            number: 4,
        },
        {
            src: null,
            text: "But behind the gate was the climbing frame. The red one. The one from the open day.",
            number: 5,
        },
    ],
};

/** Three more from the shelf, under the featured one. */
export const SHELF: SampleStory[] = [
    {
        title: "Theo’s First Night Without the Light",
        child: "Theo, 4",
        situation: "Scared of the dark",
        kid: 1,
        pages: 8,
        pdf: null,
        film: { src: null, poster: null, duration: "3:12" },
        spread: [
            { src: null, text: "", number: 1 },
            { src: null, text: "", number: 2 },
        ],
    },
    {
        title: "Ada and the Very Big Brother Job",
        child: "Ada, 6",
        situation: "A baby brother arriving",
        kid: 3,
        pages: 12,
        pdf: null,
        film: { src: null, poster: null, duration: "4:05" },
        spread: [
            { src: null, text: "", number: 1 },
            { src: null, text: "", number: 2 },
        ],
    },
    {
        title: "Sam Says Goodbye to Biscuit",
        child: "Sam, 7",
        situation: "The family dog died",
        kid: 6,
        pages: 10,
        pdf: null,
        film: { src: null, poster: null, duration: "3:40" },
        spread: [
            { src: null, text: "", number: 1 },
            { src: null, text: "", number: 2 },
        ],
    },
];
