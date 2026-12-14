/**
 * Hand-encoded public-domain melodies for Bounce Reel.
 * Compositions only (no recordings). Every composer died more than 70 years
 * ago (UK/EU), or the tune is traditional folk with no living author.
 */
import type { Song } from './notes';

const PD = {
  licence: 'public-domain' as const,
  safeToPost: true as const,
};

/** Existing + new public-domain built-ins. Stable ids for automation. */
export const PUBLIC_DOMAIN_SONGS: Song[] = [
  {
    id: 'fur-elise',
    title: 'Für Elise (opening)',
    composer: 'Beethoven',
    group: 'Public domain',
    ...PD,
    notes: [
      76, 75, 76, 75, 76, 71, 74, 72, // E5 D#5 E5 D#5 E5 B4 D5 C5
      69, 60, 64, 69, 71, // A4, C4 E4 A4, B4
      64, 68, 71, 72, // E4 G#4 B4, C5
      64, 76, 75, 76, 75, 76, 71, 74, 72,
      69, 60, 64, 69, 71,
      64, 72, 71, 69, // E4 C5 B4 A4
    ],
  },
  {
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    composer: 'Beethoven',
    group: 'Public domain',
    ...PD,
    notes: [
      64, 64, 65, 67, 67, 65, 64, 62, // E E F G G F E D
      60, 60, 62, 64, 64, 62, 62, // C C D E E D D
      64, 64, 65, 67, 67, 65, 64, 62,
      60, 60, 62, 64, 62, 60, 60, // C C D E D C C
      62, 62, 64, 60, 62, 64, 65, 64, 60, // D D E C D E F E C
      62, 64, 65, 64, 62, 60, 62, 55, // D E F E D C D G3
      64, 64, 65, 67, 67, 65, 64, 62,
      60, 60, 62, 64, 62, 60, 60,
    ],
  },
  {
    id: 'twinkle',
    title: 'Twinkle Twinkle Little Star',
    composer: 'Traditional',
    group: 'Public domain',
    ...PD,
    notes: [
      60, 60, 67, 67, 69, 69, 67, // C C G G A A G
      65, 65, 64, 64, 62, 62, 60, // F F E E D D C
      67, 67, 65, 65, 64, 64, 62, // G G F F E E D
      67, 67, 65, 65, 64, 64, 62,
      60, 60, 67, 67, 69, 69, 67,
      65, 65, 64, 64, 62, 62, 60,
    ],
  },
  {
    id: 'canon',
    title: 'Canon in D (melody)',
    composer: 'Pachelbel',
    group: 'Public domain',
    ...PD,
    notes: [
      78, 76, 74, 73, 71, 69, 71, 73, // F#5 E5 D5 C#5 B4 A4 B4 C#5
      74, 73, 71, 69, 67, 66, 67, 64, // D5 C#5 B4 A4 G4 F#4 G4 E4
      66, 64, 62, 61, 59, 57, 59, 61, // F#4 E4 D4 C#4 B3 A3 B3 C#4
      62, 61, 59, 57, 55, 54, 55, 52, // D4 C#4 B3 A3 G3 F#3 G3 E3
      74, 66, 69, 66, 71, 66, 69, 66, // D5 F#4 A4 F#4 B4 F#4 A4 F#4
      74, 66, 69, 66, 73, 66, 69, 66, // D5 F#4 A4 F#4 C#5 F#4 A4 F#4
    ],
  },
  {
    id: 'greensleeves',
    title: 'Greensleeves',
    composer: 'Traditional',
    group: 'Public domain',
    ...PD,
    notes: [
      69, 72, 74, 76, 77, 76, 74, 71, // A4 C5 D5 E5 F5 E5 D5 B4
      67, 69, 71, 72, 69, // G4 A4 B4 C5 A4
      69, 68, 69, 71, 68, 64, // A4 G#4 A4 B4 G#4 E4
      69, 72, 74, 76, 77, 76, 74, 71,
      67, 69, 71, 72, 71, 69, 68, 66, 68, 69, // ... B4 A4 G#4 F#4 G#4 A4
    ],
  },

  // --- Strong Shorts candidates (building / fast / instant hooks) ---

  {
    // Edvard Grieg, d. 1907
    id: 'mountain-king',
    title: 'In the Hall of the Mountain King',
    composer: 'Grieg',
    group: 'Public domain',
    ...PD,
    notes: [
      // Climbing motif in B minor — starts low, rises, then races
      59, 58, 59, 58, 59, 58, 59, 58, // B3 A#3 …
      59, 61, 62, 61, 62, 61, 62, 61, // B3 C#4 D4 …
      62, 64, 66, 64, 66, 64, 66, 64, // D4 E4 F#4 …
      66, 67, 69, 67, 69, 67, 69, 67, // F#4 G4 A4 …
      71, 70, 71, 70, 71, 70, 71, 70, // B4 A#4 … (octave up)
      71, 73, 74, 73, 74, 73, 74, 73,
      74, 76, 78, 76, 78, 76, 78, 76,
      78, 79, 81, 79, 81, 79, 81, 79,
      83, 81, 79, 78, 76, 74, 73, 71, 69, 67, 66, 64, 62, 61, 59, // cascade home
    ],
  },
  {
    // Nikolai Rimsky-Korsakov, d. 1908
    id: 'bumblebee',
    title: 'Flight of the Bumblebee (opening)',
    composer: 'Rimsky-Korsakov',
    group: 'Public domain',
    ...PD,
    notes: [
      // Chromatic dive and climb — instant recognition
      76, 75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64, // E5 → E4
      63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, // back up
      77, 78, 79, 80, 81, 80, 79, 78, 77, 76, 75, 74, 73, 72, // peak & fall
      71, 70, 69, 68, 67, 66, 65, 64, 65, 66, 67, 68, 69, 70, 71, 72,
      76, 75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64, 76,
    ],
  },
  {
    // Jacques Offenbach, d. 1880 — Infernal Galop ("Can-can")
    id: 'cancan',
    title: "Can-can (Infernal Galop)",
    composer: 'Offenbach',
    group: 'Public domain',
    ...PD,
    notes: [
      // High kicking arpeggios — C major then up
      72, 76, 79, 84, 79, 76, 72, 76, 79, 84, 79, 76, // C E G C …
      74, 78, 81, 86, 81, 78, 74, 78, 81, 86, 81, 78, // D F# A D …
      76, 79, 83, 88, 83, 79, 76, 79, 83, 88, 83, 79, // E G B E …
      84, 83, 81, 79, 77, 76, 74, 72, // C cascade
      72, 76, 79, 84, 88, 84, 79, 76, 72, 67, 72, 76, 79, 84,
    ],
  },
  {
    // Gioachino Rossini, d. 1868
    id: 'william-tell',
    title: 'William Tell Overture (finale)',
    composer: 'Rossini',
    group: 'Public domain',
    ...PD,
    notes: [
      // Gallop fanfare — three-note cells then leap
      72, 72, 72, 72, 72, 72, 72, 76, 79, 84, // C… E G C
      83, 83, 83, 83, 83, 83, 83, 74, 77, 83, // B… D F B
      81, 81, 81, 81, 81, 81, 81, 72, 76, 81, // A… C E A
      79, 76, 72, 67, 72, 76, 79, 84, // G E C G C E G C
      72, 72, 72, 72, 72, 72, 72, 76, 79, 84,
      86, 84, 83, 81, 79, 77, 76, 74, 72,
    ],
  },
  {
    // Wolfgang Amadeus Mozart, d. 1791
    id: 'alla-turca',
    title: 'Rondo alla Turca (opening)',
    composer: 'Mozart',
    group: 'Public domain',
    ...PD,
    notes: [
      // March-like A minor → A major hook
      71, 69, 68, 69, 72, 71, 70, 71, // B A G# A | C B A# B
      74, 73, 72, 73, 76, 74, 72, 71, // D C# C C# | E D C B
      69, 71, 72, 74, 72, 71, 69, 68, 69, // A B C D C B A G# A
      81, 80, 81, 80, 81, 76, 81, 84, // A5 G#5 A5 … E5 A5 C6
      83, 81, 80, 81, 76, 74, 72, 71, 69, 71, 72, 74, 72, 71, 69,
    ],
  },
  {
    // Scott Joplin, d. 1917
    id: 'entertainer',
    title: 'The Entertainer (opening)',
    composer: 'Joplin',
    group: 'Public domain',
    ...PD,
    notes: [
      // Classic rag right-hand hook
      75, 76, 72, 69, 71, 67, 64, 60, // D# E C A | B G E C
      69, 75, 76, 72, 69, 71, 67, // A D# E C A B G
      60, 64, 67, 72, 76, 74, 71, // C E G C E D B
      62, 66, 69, 74, 79, 77, 74, // D F# A D G F D
      72, 71, 69, 67, 65, 64, 62, 60, // walk down
      75, 76, 72, 69, 71, 67, 64, 60, 69, 72, 76, 79, 84,
    ],
  },
  {
    // Scott Joplin, d. 1917
    id: 'maple-leaf',
    title: 'Maple Leaf Rag (opening)',
    composer: 'Joplin',
    group: 'Public domain',
    ...PD,
    notes: [
      // Syncopated Ab-major rag motif (sounding pitch)
      70, 72, 75, 77, 75, 72, 70, 68, // A# C D# F D# C A# G#
      70, 72, 75, 77, 80, 77, 75, 72, // climb
      70, 68, 65, 68, 70, 72, 75, 72, 70, 68, // turnaround
      75, 77, 80, 82, 80, 77, 75, 72, 70, 72, 75, 77,
      80, 82, 84, 82, 80, 77, 75, 72, 70, 68, 65, 68, 70,
    ],
  },
  {
    // Russian folk (Korobeiniki) — melody behind Tetris; traditional, PD
    id: 'korobeiniki',
    title: 'Korobeiniki (Tetris theme)',
    composer: 'Traditional (Russian folk)',
    group: 'Public domain',
    ...PD,
    notes: [
      76, 71, 72, 74, 72, 71, 69, 69, 72, 76, 74, 72, // E B C D C B | A A C E D C
      71, 71, 72, 74, 76, 72, 69, 69, // B B C D E | C A A
      74, 74, 77, 81, 79, 77, 76, 76, 72, 76, 74, 72, // D D F A G F | E E C E D C
      71, 71, 72, 74, 76, 72, 69, 69, // B B C D E | C A A
      76, 71, 72, 74, 72, 71, 69, 69, 72, 76, 74, 72, 71, 71, 72, 74, 76, 72, 69, 69,
    ],
  },
  {
    // Georges Bizet, d. 1875
    id: 'habanera',
    title: 'Habanera (Carmen)',
    composer: 'Bizet',
    group: 'Public domain',
    ...PD,
    notes: [
      // "L'amour est un oiseau rebelle" — D minor cell
      62, 69, 70, 69, 68, 69, 70, 69, // D A Bb A | Ab A Bb A
      62, 69, 70, 69, 68, 69, 70, 69,
      65, 72, 73, 72, 71, 72, 73, 72, // F C Db C | B C Db C
      65, 72, 73, 72, 71, 72, 73, 72,
      62, 69, 70, 69, 67, 65, 64, 62, 61, 62, 64, 65, 67, 69, 70, 69, 62,
    ],
  },
  {
    // Richard Wagner, d. 1883
    id: 'valkyries',
    title: 'Ride of the Valkyries (motif)',
    composer: 'Wagner',
    group: 'Public domain',
    ...PD,
    notes: [
      // Galloping B-major fanfare
      71, 71, 71, 71, 74, 71, 71, 74, 71, 74, 78, // B B B | B D B | B D B D F#
      76, 74, 71, 74, 78, 76, 74, 71, // E D B D F# E D B
      71, 71, 71, 71, 74, 71, 71, 74, 71, 74, 78,
      81, 78, 74, 78, 81, 83, 81, 78, 74, 71, // A F# D F# A B A F# D B
      74, 78, 81, 83, 86, 83, 81, 78, 74, 71, 67, 71, 74, 78, 81,
    ],
  },
  {
    // J.S. Bach, d. 1750 — BWV 565 opening (attribution traditional)
    id: 'toccata-dm',
    title: 'Toccata and Fugue in D minor (opening)',
    composer: 'Bach',
    group: 'Public domain',
    ...PD,
    notes: [
      // Mordent on A, then sequential echoes
      81, 79, 81, 69, // A5 G5 A5 A4
      74, 73, 74, 69, // D5 C#5 D5 A4
      77, 76, 77, 74, // F5 E5 F5 D5
      81, 80, 81, 82, 81, 80, 81, // A5 G#5 A5 Bb5 A5 G#5 A5
      69, 74, 77, 81, 84, 81, 77, 74, // A4 D5 F5 A5 C6 …
      81, 79, 81, 69, 74, 73, 74, 69, 77, 76, 77, 74, 81, 79, 77, 74, 69,
    ],
  },
  {
    // Ludwig van Beethoven, d. 1827 — Op. 27 No. 2, 3rd mov. figure
    id: 'moonlight-presto',
    title: 'Moonlight Sonata (3rd movement)',
    composer: 'Beethoven',
    group: 'Public domain',
    ...PD,
    notes: [
      // Rising C# minor arpeggios — dramatic and fast
      56, 61, 64, 68, 73, 76, 80, 76, 73, 68, 64, 61, // G#3 → G#5 cascade
      54, 61, 63, 66, 73, 75, 78, 75, 73, 66, 63, 61, // F#3 figure
      56, 61, 64, 68, 73, 76, 80, 85, 80, 76, 73, 68, // climb higher
      64, 68, 73, 76, 80, 85, 88, 85, 80, 76, 73, 68, 64, 61, 56,
    ],
  },
  {
    // Antonio Vivaldi, d. 1741 — Summer, Presto
    id: 'summer-presto',
    title: 'Summer Presto (Four Seasons)',
    composer: 'Vivaldi',
    group: 'Public domain',
    ...PD,
    notes: [
      // Storm presto — repeated tonic then scalar rush
      79, 79, 79, 79, 80, 79, 77, 75, 74, 75, 77, 79, // G G G G Ab G F Eb D Eb F G
      79, 79, 79, 79, 80, 79, 77, 75, 74, 75, 77, 79,
      82, 82, 82, 82, 84, 82, 80, 79, 77, 79, 80, 82, // Bb rush
      86, 84, 82, 80, 79, 77, 75, 74, 75, 77, 79, 82, 86, 91,
    ],
  },
  {
    // Antonio Vivaldi, d. 1741 — Winter, Allegro non molto
    id: 'winter',
    title: 'Winter (Four Seasons)',
    composer: 'Vivaldi',
    group: 'Public domain',
    ...PD,
    notes: [
      // Icy repeated notes then frost scales
      74, 74, 74, 74, 74, 74, 74, 74, // D5×8
      72, 71, 69, 67, 66, 67, 69, 71, // C B A G F# G A B
      74, 74, 74, 74, 74, 74, 74, 74,
      76, 77, 79, 81, 79, 77, 76, 74, // E F G A G F E D
      72, 71, 69, 67, 66, 64, 62, 61, 62, 64, 66, 67, 69, 71, 74, 76, 77, 79, 81,
    ],
  },
  {
    // Camille Saint-Saëns, d. 1921
    id: 'danse-macabre',
    title: 'Danse Macabre (theme)',
    composer: 'Saint-Saëns',
    group: 'Public domain',
    ...PD,
    notes: [
      // Tritone waltz — A↔Bb then E↔F
      69, 70, 69, 70, 69, 70, 64, 65, 64, 65, 64, 65, // A Bb … | E F …
      69, 70, 72, 74, 72, 70, 69, 67, 65, 64, // climb & fall
      69, 70, 69, 70, 69, 70, 64, 65, 64, 65, 64, 65,
      72, 74, 76, 77, 76, 74, 72, 70, 69, 67, 65, 64, 62, 64, 65, 67, 69,
    ],
  },
  {
    // Johannes Brahms, d. 1897
    id: 'hungarian-5',
    title: 'Hungarian Dance No. 5',
    composer: 'Brahms',
    group: 'Public domain',
    ...PD,
    notes: [
      // G-minor csárdás hook
      74, 70, 74, 70, 74, 75, 77, 79, 77, 75, 74, // D Bb D Bb | D Eb F G F Eb D
      72, 69, 72, 69, 72, 74, 75, 77, 75, 74, 72, // C A C A | C D Eb F Eb D C
      70, 67, 70, 72, 74, 75, 74, 72, 70, // Bb G Bb C D Eb D C Bb
      74, 70, 74, 70, 74, 75, 77, 79, 81, 79, 77, 75, 74, 72, 70, 67, 70, 74,
    ],
  },
  {
    // Traditional Jewish folk (commonly attributed 19th c.; no living author)
    id: 'hava-nagila',
    title: 'Hava Nagila',
    composer: 'Traditional',
    group: 'Public domain',
    ...PD,
    notes: [
      64, 66, 67, 69, 71, 69, 67, 66, // E F# G A B A G F#
      64, 66, 67, 69, 71, 72, 71, 69, 67, 66, 64, // climb to C
      64, 64, 64, 64, 66, 67, 69, // E E E E F# G A
      71, 71, 71, 71, 72, 74, 76, // B B B B C D E
      76, 74, 72, 71, 69, 67, 66, 64, // cascade
      64, 66, 67, 69, 71, 72, 74, 76, 79, 76, 74, 72, 71, 69, 67, 64,
    ],
  },
  {
    // W.A. Mozart, d. 1791
    id: 'eine-kleine',
    title: 'Eine kleine Nachtmusik (opening)',
    composer: 'Mozart',
    group: 'Public domain',
    ...PD,
    notes: [
      79, 74, 79, 74, 79, 74, 79, 83, 86, // G D G D G D G B D
      84, 81, 84, 81, 84, 81, 78, 81, 74, // C A C A C A F# A D
      79, 74, 79, 74, 79, 74, 79, 83, 86,
      88, 86, 84, 83, 81, 79, 78, 76, 74, // E D C B A G F# E D
      79, 81, 83, 84, 86, 84, 83, 81, 79, 74, 79, 86,
    ],
  },
  {
    // Ludwig van Beethoven, d. 1827 — Symphony No. 5 motif
    id: 'symphony-5',
    title: 'Symphony No. 5 (opening)',
    composer: 'Beethoven',
    group: 'Public domain',
    ...PD,
    notes: [
      67, 67, 67, 63, 65, 65, 65, 62, // G G G Eb | F F F D
      67, 67, 67, 63, 65, 65, 65, 62, 60, // … C
      67, 67, 67, 63, 68, 68, 68, 65, // G G G Eb | Ab Ab Ab F
      67, 67, 67, 63, 65, 65, 65, 62, 60,
      72, 72, 72, 68, 70, 70, 70, 67, // C C C Ab | Bb Bb Bb G
      72, 72, 72, 68, 70, 70, 70, 67, 65, 63, 62, 60,
    ],
  },
  {
    // Pyotr Ilyich Tchaikovsky, d. 1893
    id: 'swan-lake',
    title: 'Swan Lake (theme)',
    composer: 'Tchaikovsky',
    group: 'Public domain',
    ...PD,
    notes: [
      78, 74, 69, 74, 78, // F# D A D F#
      76, 73, 69, 73, 76, // E C# A C# E
      74, 69, 66, 69, 74, // D A F# A D
      73, 69, 66, 64, 66, 69, // C# A F# E F# A
      78, 74, 69, 74, 78, 81, 78, 74, // climb
      76, 73, 69, 73, 76, 79, 76, 73,
      74, 78, 81, 86, 81, 78, 74, 69, 66, 69, 74,
    ],
  },
  {
    // Christian Petzold (often attr. Bach), d. 1733 — Minuet in G
    id: 'minuet-g',
    title: 'Minuet in G',
    composer: 'Petzold (attr. Bach)',
    group: 'Public domain',
    ...PD,
    notes: [
      74, 71, 69, 67, 69, 71, 67, // D B A G | A B G
      74, 71, 69, 67, 69, 71, 67,
      76, 72, 71, 69, 71, 72, 69, // E C B A | B C A
      76, 72, 71, 69, 71, 72, 69,
      74, 76, 78, 79, 78, 76, 74, 71, 69, 67, // rise & settle
      69, 71, 67, 66, 67, 69, 71, 74, 71, 67,
    ],
  },

  // --- Christmas pack (public-domain carols) ---

  {
    // James Lord Pierpont, d. 1893 — "One Horse Open Sleigh" / Jingle Bells (1857)
    id: 'jingle-bells',
    title: 'Jingle Bells (chorus)',
    composer: 'James Pierpont, 1857',
    group: 'Public domain',
    ...PD,
    notes: [
      76, 76, 76, 76, 76, 76, // E E E, E E E
      76, 79, 72, 74, 76, // E G C D E
      77, 77, 77, 77, 77, 76, 76, 76, 76, 76, // F F F F F E E E E E
      74, 74, 76, 74, 79, // D D E D G
      76, 76, 76, 76, 76, 76,
      76, 79, 72, 74, 76,
      77, 77, 77, 77, 77, 76, 76, 76, // F F F F F E E E
      79, 79, 77, 74, 72, // G G F D C
    ],
  },
  {
    // Traditional Welsh Nos Galan; English Christmas lyric later — melody PD
    id: 'deck-the-halls',
    title: 'Deck the Halls',
    composer: 'Traditional Welsh (Nos Galan)',
    group: 'Public domain',
    ...PD,
    notes: [
      67, 65, 64, 62, 60, 62, 64, 60, // G F E D C D E C
      62, 64, 65, 62, 64, 62, 60, 59, 60, // fa la la la la, la la la la
      67, 65, 64, 62, 60, 62, 64, 60,
      62, 64, 65, 62, 64, 62, 60, 59, 60,
      62, 64, 65, 62, 64, 65, 67, 62, // Don we now our gay apparel
      64, 66, 67, 69, 71, 72, 71, 69, 67, // fa la la, la la la, la la la
      67, 65, 64, 62, 60, 62, 64, 60,
      69, 69, 69, 69, 67, 65, 64, 62, 60, // fa la la la la, la la la la
    ],
  },
  {
    // Franz Xaver Gruber (d. 1863) / Joseph Mohr (d. 1848) — 1818
    id: 'silent-night',
    title: 'Silent Night',
    composer: 'Gruber / Mohr, 1818',
    group: 'Public domain',
    ...PD,
    notes: [
      67, 69, 67, 64, 67, 69, 67, 64, // G A G E, G A G E
      74, 74, 71, 72, 72, 67, // D D B, C C G
      69, 69, 72, 71, 69, 67, 69, 67, 64, // A A C B A G A G E
      69, 69, 72, 71, 69, 67, 69, 67, 64,
      74, 74, 77, 74, 71, 72, 76, // D D F D B C E
      72, 67, 64, 67, 65, 74, 72, // C G E G F D C
    ],
  },
];
