"use strict";

const materials = {
  plastic: {
    name: "Plastic",
    short: "Bottles, tubs & containers",
    examples: "Drink bottles, some food tubs, rigid containers",
    advice: "Empty the container. Check its material marking and whether your local collector accepts that plastic.",
    tips: [
      "Empty leftover food or liquid.",
      "Check the packaging and your collector’s accepted materials.",
      "Follow local guidance for lids and soft plastics.",
    ],
    caution: "A recycling symbol does not guarantee local acceptance. Films and multilayer packaging may need separate collection.",
  },
  paper: {
    name: "Paper",
    short: "Paper, cartons & cardboard",
    examples: "Newspapers, office paper, clean cardboard",
    advice: "Keep paper clean and dry. Flatten accepted cardboard; check coated or food-soiled paper separately.",
    tips: [
      "Keep accepted paper away from food and liquids.",
      "Flatten clean boxes where your collector requests it.",
      "Check separately for waxed, laminated, or coated paper.",
    ],
    caution: "Food-soiled or coated paper may not belong with clean paper. Check the local collection rules.",
  },
  metal: {
    name: "Metal",
    short: "Drink cans & food tins",
    examples: "Aluminum drink cans, steel food tins",
    advice: "Empty food and drink cans and check local acceptance. Sharp or pressurized containers need separate care.",
    tips: [
      "Empty food and drink containers.",
      "Check which metal packaging your collector accepts.",
      "Follow separate instructions for aerosol or pressurized cans.",
    ],
    caution: "Do not puncture pressurized containers. Sharp or hazardous containers need specific local instructions.",
  },
  glass: {
    name: "Glass",
    short: "Glass bottles & jars",
    examples: "Intact drink bottles, ordinary food jars",
    advice: "Empty intact bottles and jars and check local acceptance. Keep ceramics and other glass types separate.",
    tips: [
      "Empty accepted bottles and jars.",
      "Check local instructions for lids and glass colors.",
      "Keep glass safely contained before collection.",
    ],
    caution: "Broken glass is a sharp hazard. Do not handle fragments with bare hands; ask your collector how to contain and label them.",
  },
  uncertain: {
    name: "Uncertain",
    short: "Pause, check & sort safely",
    examples: "Mixed materials, unclear packaging, unfamiliar items",
    advice: "Check the label and ask your local collector. Keep unidentified or hazardous items out of ordinary recycling.",
    tips: [
      "Check labels and identify the material manually.",
      "Keep unfamiliar or hazardous items out of ordinary recycling.",
      "Ask your barangay / LGU or collector about the correct route.",
    ],
    caution: "Batteries, chemicals, electronics, and sharps may need dedicated collection.",
  }
};
