// Hand-made lists for the "category" and "trainer" questions, by game id
// (National Dex number, or a form's id from data/pokemon-stats.js).
//
// Categories count every form of a listed species (Hisuian Typhlosion is a
// starter's evolution). Trainers count only what's listed: a regional form
// counts only if its own id is here (Opal's Galarian Weezing, 10167), and an
// alternate form only if it is, or if the listed species has no named forms.
//
// Trainer teams are from the main-series games, the first-battle teams in the
// original release, third versions and remakes (not rematches, Battle
// Tree/Frontier, or Masters). Ash's list is every Pokemon he owned or used
// in the anime series: ones he released, traded or gave away, and ones he
// only had for a while (Haunter, Larvitar), but not other people's Pokemon
// that travelled with him.
window.QWILLION_POKEMON_LISTS = {
  categories: {
    // Grass, Fire and Water starters of every generation and their evolutions.
    starter: [
      1, 2, 3, 4, 5, 6, 7, 8, 9,
      152, 153, 154, 155, 156, 157, 158, 159, 160,
      252, 253, 254, 255, 256, 257, 258, 259, 260,
      387, 388, 389, 390, 391, 392, 393, 394, 395,
      495, 496, 497, 498, 499, 500, 501, 502, 503,
      650, 651, 652, 653, 654, 655, 656, 657, 658,
      722, 723, 724, 725, 726, 727, 728, 729, 730,
      810, 811, 812, 813, 814, 815, 816, 817, 818,
      906, 907, 908, 909, 910, 911, 912, 913, 914
    ],
    // Revived from a fossil, and their evolutions.
    fossil: [
      138, 139, 140, 141, 142, 345, 346, 347, 348, 408, 409, 410, 411,
      564, 565, 566, 567, 696, 697, 698, 699, 880, 881, 882, 883
    ],
    // Three-stage lines whose final form has a 600 base stat total.
    pseudo: [
      147, 148, 149, 246, 247, 248, 371, 372, 373, 374, 375, 376, 443, 444, 445,
      633, 634, 635, 704, 705, 706, 782, 783, 784, 885, 886, 887, 996, 997, 998
    ],
    "ultra-beast": [793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806],
    // Ancient and Future Paradox Pokemon, including Koraidon and Miraidon.
    paradox: [
      984, 985, 986, 987, 988, 989, 1005, 1009, 1020, 1021, 1007,
      990, 991, 992, 993, 994, 995, 1006, 1010, 1022, 1023, 1008
    ],
    // On the box of a main-series game (Red/Green/Blue through Scarlet/Violet,
    // remakes and Let's Go included): the form shown, or any form of it.
    "box-art": [
      6, 3, 9, 25, 133, 250, 249, 245, 383, 382, 384, 483, 484, 10007,
      643, 644, 10022, 10023, 716, 717, 791, 792, 10155, 10156, 10188, 10189, 493, 1007, 1008
    ],
    // The small Electric-type "Pikachu clones", one or two a generation
    // (not Pikachu's own line).
    "pikachu-clone": [311, 312, 417, 587, 702, 777, 877, 921, 922, 923]
  },

  // group: "ash", "gym-leader", "elite-four" or "champion".
  trainers: [
    { key: "ash", name: "Ash", teams: [{ group: "ash", ids: [
      25, 10, 11, 12, 17, 18, 1, 4, 5, 6, 7, 98, 99, 20, 57, 89, 128, 131, 143, 93,
      214, 152, 153, 155, 156, 158, 164, 231, 232, 246,
      276, 277, 252, 253, 254, 341, 324, 361, 362, 190,
      396, 397, 398, 387, 388, 389, 390, 391, 392, 418, 207, 472, 443,
      519, 520, 521, 501, 495, 498, 499, 540, 541, 542, 559, 536, 524, 525, 552, 553,
      656, 657, 658, 661, 662, 663, 701, 704, 705, 706, 714, 715,
      722, 744, 10152, 725, 726, 727, 803, 804, 808, 809, 789, 790, 791,
      94, 149, 447, 448, 10166, 865, 882,
      // From Bulbapedia's category of Ash's Pokemon: ones he only had or used for a while.
      15, 22, 122, 121
    ] }] },

    // ---- Kanto ----
    { key: "brock", name: "Brock", teams: [{ group: "gym-leader", region: "kanto", ids: [74, 95, 75, 111, 139, 141] }] },
    { key: "misty", name: "Misty", teams: [{ group: "gym-leader", region: "kanto", ids: [120, 121, 55, 195, 131] }] },
    { key: "lt-surge", name: "Lt. Surge", teams: [{ group: "gym-leader", region: "kanto", ids: [100, 25, 26, 101, 82, 125] }] },
    { key: "erika", name: "Erika", teams: [{ group: "gym-leader", region: "kanto", ids: [71, 114, 45, 70, 44, 189, 182] }] },
    { key: "koga", name: "Koga", teams: [
      { group: "gym-leader", region: "kanto", ids: [109, 89, 110, 48, 49] },
      { group: "elite-four", region: "johto", ids: [168, 49, 205, 89, 169] }
    ] },
    { key: "janine", name: "Janine", teams: [{ group: "gym-leader", region: "kanto", ids: [169, 110, 168, 49] }] },
    { key: "sabrina", name: "Sabrina", teams: [{ group: "gym-leader", region: "kanto", ids: [64, 122, 49, 65, 63, 196] }] },
    { key: "blaine", name: "Blaine", teams: [{ group: "gym-leader", region: "kanto", ids: [58, 77, 78, 59, 38, 219, 126] }] },
    { key: "giovanni", name: "Giovanni", teams: [{ group: "gym-leader", region: "kanto", ids: [111, 51, 31, 34, 112, 53] }] },
    { key: "blue", name: "Blue", teams: [
      { group: "champion", region: "kanto", ids: [18, 65, 112, 130, 59, 103, 3, 6, 9, 28, 91, 38, 82, 134, 135, 136] },
      { group: "gym-leader", region: "kanto", ids: [18, 65, 112, 130, 103, 59] }
    ] },
    { key: "lorelei", name: "Lorelei", teams: [{ group: "elite-four", region: "kanto", ids: [87, 91, 80, 124, 131] }] },
    { key: "bruno", name: "Bruno", teams: [
      { group: "elite-four", region: "kanto", ids: [95, 107, 106, 68] },
      { group: "elite-four", region: "johto", ids: [237, 106, 107, 95, 68] }
    ] },
    { key: "agatha", name: "Agatha", teams: [{ group: "elite-four", region: "kanto", ids: [94, 42, 93, 24] }] },
    { key: "lance", name: "Lance", teams: [
      { group: "elite-four", region: "kanto", ids: [130, 148, 142, 149] },
      { group: "champion", region: "johto", ids: [130, 149, 6, 142] }
    ] },

    // ---- Johto ----
    { key: "falkner", name: "Falkner", teams: [{ group: "gym-leader", region: "johto", ids: [16, 17] }] },
    { key: "bugsy", name: "Bugsy", teams: [{ group: "gym-leader", region: "johto", ids: [11, 14, 123] }] },
    { key: "whitney", name: "Whitney", teams: [{ group: "gym-leader", region: "johto", ids: [35, 241] }] },
    { key: "morty", name: "Morty", teams: [{ group: "gym-leader", region: "johto", ids: [92, 93, 94] }] },
    { key: "chuck", name: "Chuck", teams: [{ group: "gym-leader", region: "johto", ids: [57, 62] }] },
    { key: "jasmine", name: "Jasmine", teams: [{ group: "gym-leader", region: "johto", ids: [81, 208] }] },
    { key: "pryce", name: "Pryce", teams: [{ group: "gym-leader", region: "johto", ids: [86, 87, 221] }] },
    { key: "clair", name: "Clair", teams: [{ group: "gym-leader", region: "johto", ids: [148, 230] }] },
    { key: "will", name: "Will", teams: [{ group: "elite-four", region: "johto", ids: [178, 124, 103, 80] }] },
    { key: "karen", name: "Karen", teams: [{ group: "elite-four", region: "johto", ids: [197, 45, 94, 198, 229] }] },

    // ---- Hoenn ----
    { key: "roxanne", name: "Roxanne", teams: [{ group: "gym-leader", region: "hoenn", ids: [74, 299] }] },
    { key: "brawly", name: "Brawly", teams: [{ group: "gym-leader", region: "hoenn", ids: [66, 296, 307] }] },
    { key: "wattson", name: "Wattson", teams: [{ group: "gym-leader", region: "hoenn", ids: [81, 100, 82, 309, 310] }] },
    { key: "flannery", name: "Flannery", teams: [{ group: "gym-leader", region: "hoenn", ids: [218, 324, 322, 323] }] },
    { key: "norman", name: "Norman", teams: [{ group: "gym-leader", region: "hoenn", ids: [327, 288, 289, 264] }] },
    { key: "winona", name: "Winona", teams: [{ group: "gym-leader", region: "hoenn", ids: [277, 279, 227, 334, 333, 357] }] },
    { key: "tate-and-liza", name: "Tate and Liza", teams: [{ group: "gym-leader", region: "hoenn", ids: [337, 338, 344, 178] }] },
    { key: "juan", name: "Juan", teams: [{ group: "gym-leader", region: "hoenn", ids: [370, 340, 364, 342, 230] }] },
    { key: "wallace", name: "Wallace", teams: [
      { group: "gym-leader", region: "hoenn", ids: [370, 340, 364, 119, 350] },
      { group: "champion", region: "hoenn", ids: [321, 73, 272, 340, 130, 350] }
    ] },
    { key: "sidney", name: "Sidney", teams: [{ group: "elite-four", region: "hoenn", ids: [262, 275, 332, 342, 359, 319] }] },
    { key: "phoebe", name: "Phoebe", teams: [{ group: "elite-four", region: "hoenn", ids: [356, 354, 302, 477] }] },
    { key: "glacia", name: "Glacia", teams: [{ group: "elite-four", region: "hoenn", ids: [364, 362, 365, 478] }] },
    { key: "drake", name: "Drake", teams: [{ group: "elite-four", region: "hoenn", ids: [372, 334, 330, 230, 373] }] },
    { key: "steven", name: "Steven", teams: [{ group: "champion", region: "hoenn", ids: [227, 344, 306, 346, 348, 376] }] },

    // ---- Sinnoh ----
    { key: "roark", name: "Roark", teams: [{ group: "gym-leader", region: "sinnoh", ids: [74, 95, 408] }] },
    { key: "gardenia", name: "Gardenia", teams: [{ group: "gym-leader", region: "sinnoh", ids: [420, 421, 387, 407] }] },
    { key: "maylene", name: "Maylene", teams: [{ group: "gym-leader", region: "sinnoh", ids: [307, 67, 448] }] },
    { key: "crasher-wake", name: "Crasher Wake", teams: [{ group: "gym-leader", region: "sinnoh", ids: [130, 195, 419] }] },
    { key: "fantina", name: "Fantina", teams: [{ group: "gym-leader", region: "sinnoh", ids: [426, 94, 429, 355, 93] }] },
    { key: "byron", name: "Byron", teams: [{ group: "gym-leader", region: "sinnoh", ids: [436, 208, 411, 82] }] },
    { key: "candice", name: "Candice", teams: [{ group: "gym-leader", region: "sinnoh", ids: [459, 215, 308, 460, 221, 478] }] },
    { key: "volkner", name: "Volkner", teams: [{ group: "gym-leader", region: "sinnoh", ids: [26, 424, 224, 405, 135, 466] }] },
    { key: "aaron", name: "Aaron", teams: [{ group: "elite-four", region: "sinnoh", ids: [269, 267, 416, 214, 452, 469, 212] }] },
    { key: "bertha", name: "Bertha", teams: [{ group: "elite-four", region: "sinnoh", ids: [195, 185, 76, 340, 450, 464, 472] }] },
    { key: "flint", name: "Flint", teams: [{ group: "elite-four", region: "sinnoh", ids: [78, 208, 426, 428, 392, 229, 136, 467] }] },
    { key: "lucian", name: "Lucian", teams: [{ group: "elite-four", region: "sinnoh", ids: [122, 203, 308, 65, 437, 196, 475] }] },
    { key: "cynthia", name: "Cynthia", teams: [{ group: "champion", region: "sinnoh", ids: [442, 407, 423, 448, 350, 445, 468] }] },

    // ---- Unova ----
    { key: "cilan", name: "Cilan", teams: [{ group: "gym-leader", region: "unova", ids: [511, 506] }] },
    { key: "chili", name: "Chili", teams: [{ group: "gym-leader", region: "unova", ids: [513, 506] }] },
    { key: "cress", name: "Cress", teams: [{ group: "gym-leader", region: "unova", ids: [515, 506] }] },
    { key: "cheren", name: "Cheren", teams: [{ group: "gym-leader", region: "unova", ids: [504, 506] }] },
    { key: "lenora", name: "Lenora", teams: [{ group: "gym-leader", region: "unova", ids: [507, 505] }] },
    { key: "roxie", name: "Roxie", teams: [{ group: "gym-leader", region: "unova", ids: [109, 544] }] },
    { key: "burgh", name: "Burgh", teams: [{ group: "gym-leader", region: "unova", ids: [544, 557, 542, 541] }] },
    { key: "elesa", name: "Elesa", teams: [{ group: "gym-leader", region: "unova", ids: [587, 523, 180] }] },
    { key: "clay", name: "Clay", teams: [{ group: "gym-leader", region: "unova", ids: [552, 536, 530, 28, 95] }] },
    { key: "skyla", name: "Skyla", teams: [{ group: "gym-leader", region: "unova", ids: [528, 521, 581, 227] }] },
    { key: "brycen", name: "Brycen", teams: [{ group: "gym-leader", region: "unova", ids: [583, 615, 614] }] },
    { key: "drayden", name: "Drayden", teams: [{ group: "gym-leader", region: "unova", ids: [611, 621, 612, 330] }] },
    { key: "marlon", name: "Marlon", teams: [{ group: "gym-leader", region: "unova", ids: [565, 321, 593] }] },
    { key: "iris", name: "Iris", teams: [
      { group: "gym-leader", region: "unova", ids: [611, 621, 612] },
      { group: "champion", region: "unova", ids: [635, 621, 567, 306, 131, 612] }
    ] },
    { key: "shauntal", name: "Shauntal", teams: [{ group: "elite-four", region: "unova", ids: [563, 593, 623, 609, 426] }] },
    { key: "grimsley", name: "Grimsley", teams: [{ group: "elite-four", region: "unova", ids: [560, 553, 510, 625] }] },
    { key: "caitlin", name: "Caitlin", teams: [{ group: "elite-four", region: "unova", ids: [579, 518, 561, 576] }] },
    { key: "marshal", name: "Marshal", teams: [{ group: "elite-four", region: "unova", ids: [538, 539, 534, 620] }] },
    { key: "alder", name: "Alder", teams: [{ group: "champion", region: "unova", ids: [617, 626, 621, 584, 589, 637] }] },

    // ---- Kalos ----
    { key: "viola", name: "Viola", teams: [{ group: "gym-leader", region: "kalos", ids: [283, 666] }] },
    { key: "grant", name: "Grant", teams: [{ group: "gym-leader", region: "kalos", ids: [698, 696] }] },
    { key: "korrina", name: "Korrina", teams: [{ group: "gym-leader", region: "kalos", ids: [619, 67, 701] }] },
    { key: "ramos", name: "Ramos", teams: [{ group: "gym-leader", region: "kalos", ids: [189, 70, 673] }] },
    { key: "clemont", name: "Clemont", teams: [{ group: "gym-leader", region: "kalos", ids: [587, 82, 695] }] },
    { key: "valerie", name: "Valerie", teams: [{ group: "gym-leader", region: "kalos", ids: [303, 122, 700] }] },
    { key: "olympia", name: "Olympia", teams: [{ group: "gym-leader", region: "kalos", ids: [561, 199, 678] }] },
    { key: "wulfric", name: "Wulfric", teams: [{ group: "gym-leader", region: "kalos", ids: [460, 615, 713] }] },
    { key: "malva", name: "Malva", teams: [{ group: "elite-four", region: "kalos", ids: [668, 324, 609, 663] }] },
    { key: "siebold", name: "Siebold", teams: [{ group: "elite-four", region: "kalos", ids: [693, 121, 130, 689] }] },
    { key: "wikstrom", name: "Wikstrom", teams: [{ group: "elite-four", region: "kalos", ids: [707, 476, 212, 681] }] },
    { key: "drasna", name: "Drasna", teams: [{ group: "elite-four", region: "kalos", ids: [691, 621, 334, 715] }] },
    { key: "diantha", name: "Diantha", teams: [{ group: "champion", region: "kalos", ids: [701, 697, 699, 711, 706, 282] }] },

    // ---- Alola (no Gym Leaders; the first Champion is the player) ----
    { key: "hala", name: "Hala", teams: [{ group: "elite-four", region: "alola", ids: [297, 57, 760, 62, 740] }] },
    { key: "olivia", name: "Olivia", teams: [{ group: "elite-four", region: "alola", ids: [369, 703, 10111, 476, 10126] }] },
    { key: "acerola", name: "Acerola", teams: [{ group: "elite-four", region: "alola", ids: [302, 426, 781, 478, 770] }] },
    { key: "kahili", name: "Kahili", teams: [{ group: "elite-four", region: "alola", ids: [227, 169, 741, 630, 733] }] },
    { key: "molayne", name: "Molayne", teams: [{ group: "elite-four", region: "alola", ids: [707, 411, 462, 376, 10106] }] },

    // ---- Galar (no Elite Four) ----
    { key: "milo", name: "Milo", teams: [{ group: "gym-leader", region: "galar", ids: [829, 830] }] },
    { key: "nessa", name: "Nessa", teams: [{ group: "gym-leader", region: "galar", ids: [118, 846, 834] }] },
    { key: "kabu", name: "Kabu", teams: [{ group: "gym-leader", region: "galar", ids: [38, 59, 851] }] },
    { key: "bea", name: "Bea", teams: [{ group: "gym-leader", region: "galar", ids: [237, 675, 865, 68] }] },
    { key: "allister", name: "Allister", teams: [{ group: "gym-leader", region: "galar", ids: [10179, 778, 864, 94] }] },
    { key: "opal", name: "Opal", teams: [{ group: "gym-leader", region: "galar", ids: [10167, 303, 468, 869] }] },
    { key: "gordie", name: "Gordie", teams: [{ group: "gym-leader", region: "galar", ids: [689, 213, 874, 839] }] },
    { key: "melony", name: "Melony", teams: [{ group: "gym-leader", region: "galar", ids: [873, 10177, 875, 131] }] },
    { key: "piers", name: "Piers", teams: [{ group: "gym-leader", region: "galar", ids: [560, 687, 435, 862] }] },
    { key: "raihan", name: "Raihan", teams: [{ group: "gym-leader", region: "galar", ids: [526, 330, 844, 884] }] },
    { key: "leon", name: "Leon", teams: [{ group: "champion", region: "galar", ids: [681, 887, 612, 537, 866, 464, 6, 812, 815, 818] }] },

    // ---- Paldea ----
    { key: "katy", name: "Katy", teams: [{ group: "gym-leader", region: "paldea", ids: [919, 917, 216] }] },
    { key: "brassius", name: "Brassius", teams: [{ group: "gym-leader", region: "paldea", ids: [548, 928, 185] }] },
    { key: "iono", name: "Iono", teams: [{ group: "gym-leader", region: "paldea", ids: [940, 939, 404, 429] }] },
    { key: "kofu", name: "Kofu", teams: [{ group: "gym-leader", region: "paldea", ids: [976, 961, 740] }] },
    { key: "larry", name: "Larry", teams: [
      { group: "gym-leader", region: "paldea", ids: [775, 982, 398] },
      { group: "elite-four", region: "paldea", ids: [357, 741, 10123, 10124, 10125, 334, 398, 973] }
    ] },
    { key: "ryme", name: "Ryme", teams: [{ group: "gym-leader", region: "paldea", ids: [354, 778, 972, 849, 10184] }] },
    { key: "tulip", name: "Tulip", teams: [{ group: "gym-leader", region: "paldea", ids: [981, 282, 956, 671] }] },
    { key: "grusha", name: "Grusha", teams: [{ group: "gym-leader", region: "paldea", ids: [873, 614, 974, 334] }] },
    { key: "rika", name: "Rika", teams: [{ group: "elite-four", region: "paldea", ids: [340, 323, 232, 51, 980] }] },
    { key: "poppy", name: "Poppy", teams: [{ group: "elite-four", region: "paldea", ids: [879, 462, 437, 823, 959] }] },
    { key: "hassel", name: "Hassel", teams: [{ group: "elite-four", region: "paldea", ids: [715, 612, 691, 841, 998] }] },
    { key: "geeta", name: "Geeta", teams: [{ group: "champion", region: "paldea", ids: [956, 673, 976, 713, 983, 970] }] }
  ]
};
