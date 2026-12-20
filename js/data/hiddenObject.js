/* ============================================================
   PLAYMONA — data/hiddenObject.js
   Hidden Object scenes. Each scene lists 12 things that belong in it
   (no odd ones out: a forest asks for a fox, not a toothbrush); each is
   a name and a box [x, y, width, height] in 0..1 picture coordinates.
   The picture is assets/images/games/hiddenObject/<id>.webp, made from
   the clean <id>-empty.png art; a scene is used only once it is in the
   asset manifest. Every name is the only one of its kind in the picture.
   Boxes were set by eye on a grid overlay (scratch tool grid.py).
   ============================================================ */
window.FF = window.FF || {};
FF.data = FF.data || {};

FF.data.hiddenObject = {
  scenes: [
    {
      id: "attic",
      name: "Cluttered Attic",
      objects: [
        { n: "oil lamp", b: [0.06, 0.055, 0.07, 0.145] },
        { n: "birdcage", b: [0.58, 0.04, 0.12, 0.165] },
        { n: "gramophone", b: [0.82, 0.36, 0.14, 0.17] },
        { n: "teddy bear", b: [0.015, 0.675, 0.09, 0.09] },
        { n: "bicycle wheel", b: [0.87, 0.53, 0.13, 0.18] },
        { n: "straw hat", b: [0.16, 0.235, 0.085, 0.075] },
        { n: "balls of wool", b: [0.555, 0.755, 0.125, 0.07] },
        { n: "cotton reels", b: [0.555, 0.848, 0.09, 0.065] },
        { n: "candles", b: [0.29, 0.29, 0.055, 0.075] },
        { n: "suitcases", b: [0.745, 0.11, 0.175, 0.13] },
        { n: "blue bottle", b: [0.93, 0.695, 0.05, 0.09] },
        { n: "rocking horse", b: [0.01, 0.62, 0.3, 0.32] }
      ]
    },
    {
      id: "wizard-library",
      name: "Wizard Library",
      objects: [
        { n: "owl", b: [0.075, 0.03, 0.095, 0.15] },
        { n: "globe", b: [0.09, 0.3, 0.065, 0.075] },
        { n: "telescope", b: [0.665, 0.08, 0.095, 0.08] },
        { n: "feather quill", b: [0.525, 0.415, 0.06, 0.09] },
        { n: "crystal ball", b: [0.66, 0.44, 0.065, 0.085] },
        { n: "cauldron", b: [0.8, 0.415, 0.14, 0.185] },
        { n: "broomstick", b: [0.865, 0.6, 0.13, 0.32] },
        { n: "sleeping cat", b: [0.04, 0.765, 0.21, 0.1] },
        { n: "scrolls", b: [0.245, 0.74, 0.14, 0.14] },
        { n: "ink bottle", b: [0.5, 0.505, 0.04, 0.05] },
        { n: "lavender", b: [0.9, 0.325, 0.055, 0.105] },
        { n: "footstool", b: [0.495, 0.66, 0.14, 0.11] }
      ]
    },
    {
      id: "pirate-ship",
      name: "Pirate Ship",
      objects: [
        { n: "parrot", b: [0.58, 0.29, 0.085, 0.125] },
        { n: "ship's wheel", b: [0.325, 0.26, 0.175, 0.19] },
        { n: "treasure map", b: [0.385, 0.49, 0.235, 0.105] },
        { n: "spyglass", b: [0.565, 0.525, 0.105, 0.045] },
        { n: "cannon", b: [0.075, 0.395, 0.14, 0.135] },
        { n: "cannonballs", b: [0.2, 0.455, 0.07, 0.065] },
        { n: "ship's bell", b: [0.165, 0.275, 0.05, 0.055] },
        { n: "dolphin", b: [0.84, 0.42, 0.11, 0.075] },
        { n: "lantern", b: [0.393, 0.16, 0.05, 0.095] },
        { n: "golden goblet", b: [0.52, 0.69, 0.045, 0.07] },
        { n: "starfish", b: [0.655, 0.885, 0.08, 0.07] },
        { n: "mop", b: [0.115, 0.6, 0.19, 0.32] }
      ]
    },
    {
      id: "greenhouse",
      name: "Greenhouse",
      objects: [
        { n: "straw hat", b: [0.88, 0.05, 0.115, 0.135] },
        { n: "garden hose", b: [0.89, 0.2, 0.105, 0.15] },
        { n: "pruning shears", b: [0.8, 0.075, 0.065, 0.165] },
        { n: "rake", b: [0.72, 0.065, 0.105, 0.3] },
        { n: "watering can", b: [0.115, 0.405, 0.17, 0.125] },
        { n: "gardening gloves", b: [0.59, 0.49, 0.09, 0.08] },
        { n: "bird bath", b: [0.735, 0.45, 0.185, 0.16] },
        { n: "robin", b: [0.895, 0.51, 0.08, 0.07] },
        { n: "hedgehog", b: [0.845, 0.855, 0.145, 0.1] },
        { n: "sunflower seeds", b: [0.475, 0.4, 0.05, 0.07] },
        { n: "plant labels", b: [0.47, 0.555, 0.055, 0.08] },
        { n: "wheelbarrow", b: [0.015, 0.695, 0.385, 0.285] }
      ]
    },
    {
      id: "inventor-workshop",
      name: "Inventor's Workshop",
      objects: [
        { n: "robot", b: [0.005, 0.345, 0.215, 0.33] },
        { n: "hammer", b: [0.163, 0.175, 0.05, 0.085] },
        { n: "telescope", b: [0.55, 0.27, 0.08, 0.1] },
        { n: "globe", b: [0.64, 0.28, 0.07, 0.09] },
        { n: "binoculars", b: [0.48, 0.335, 0.07, 0.035] },
        { n: "magnifying glass", b: [0.545, 0.39, 0.085, 0.06] },
        { n: "red vice", b: [0.265, 0.48, 0.12, 0.11] },
        { n: "hand saw", b: [0.13, 0.105, 0.055, 0.12] },
        { n: "oil lamp", b: [0.01, 0.635, 0.07, 0.12] },
        { n: "bicycle", b: [0.62, 0.58, 0.37, 0.27] },
        { n: "light bulbs", b: [0.785, 0.825, 0.205, 0.09] },
        { n: "red toolbox", b: [0.18, 0.79, 0.21, 0.16] }
      ]
    },
    {
      id: "bakery",
      name: "Bakery",
      objects: [
        { n: "sunflowers", b: [0.31, 0.01, 0.085, 0.07] },
        { n: "baguettes", b: [0.235, 0.08, 0.095, 0.075] },
        { n: "macarons", b: [0.33, 0.345, 0.085, 0.075] },
        { n: "gift box", b: [0.445, 0.36, 0.125, 0.085] },
        { n: "honey jar", b: [0.895, 0.475, 0.055, 0.065] },
        { n: "teapot", b: [0.795, 0.68, 0.105, 0.095] },
        { n: "teacup", b: [0.86, 0.74, 0.07, 0.05] },
        { n: "sleeping cat", b: [0.605, 0.8, 0.165, 0.075] },
        { n: "rolling pin", b: [0.05, 0.755, 0.23, 0.075] },
        { n: "cookie cutters", b: [0.085, 0.845, 0.11, 0.055] },
        { n: "whisk", b: [0.46, 0.695, 0.095, 0.09] },
        { n: "wheat", b: [0, 0.44, 0.12, 0.15] }
      ]
    },
    {
      id: "moon-base",
      name: "Moon Base",
      objects: [
        { n: "Earth", b: [0.08, 0.015, 0.155, 0.125] },
        { n: "comet", b: [0.295, 0.02, 0.12, 0.065] },
        { n: "rocket", b: [0.455, 0, 0.12, 0.205] },
        { n: "satellite dish", b: [0.735, 0.04, 0.115, 0.11] },
        { n: "flag", b: [0.915, 0.035, 0.065, 0.1] },
        { n: "solar panels", b: [0.8, 0.14, 0.2, 0.065] },
        { n: "moon buggy", b: [0.26, 0.41, 0.245, 0.165] },
        { n: "robot rover", b: [0.405, 0.645, 0.2, 0.155] },
        { n: "spaceship", b: [0.7, 0.485, 0.29, 0.18] },
        { n: "oxygen tanks", b: [0.19, 0.655, 0.095, 0.13] },
        { n: "camera", b: [0.458, 0.345, 0.047, 0.075] },
        { n: "blue crystals", b: [0.6, 0.425, 0.06, 0.05] }
      ]
    },
    {
      id: "castle-kitchen",
      name: "Castle Kitchen",
      objects: [
        { n: "dog", b: [0.525, 0.73, 0.275, 0.135] },
        { n: "roast turkey", b: [0.49, 0.465, 0.17, 0.085] },
        { n: "cooking pot", b: [0.545, 0.265, 0.105, 0.135] },
        { n: "copper kettle", b: [0.455, 0, 0.1, 0.1] },
        { n: "mortar and pestle", b: [0.4, 0.065, 0.05, 0.055] },
        { n: "cheese", b: [0.24, 0.49, 0.11, 0.055] },
        { n: "butter", b: [0.575, 0.56, 0.065, 0.03] },
        { n: "pepper mill", b: [0.163, 0.435, 0.035, 0.075] },
        { n: "barrel", b: [0.895, 0.285, 0.1, 0.105] },
        { n: "bucket", b: [0.8, 0.8, 0.15, 0.15] },
        { n: "carrots", b: [0.02, 0.73, 0.13, 0.08] },
        { n: "red cabbage", b: [0.31, 0.815, 0.085, 0.065] }
      ]
    },
    {
      id: "fairy-forest",
      name: "Fairy Forest",
      objects: [
        { n: "bluebird", b: [0.035, 0, 0.09, 0.08] },
        { n: "deer", b: [0.805, 0.235, 0.13, 0.165] },
        { n: "squirrel", b: [0.74, 0.335, 0.08, 0.085] },
        { n: "hedgehog", b: [0.845, 0.5, 0.05, 0.05] },
        { n: "fox", b: [0.74, 0.72, 0.23, 0.14] },
        { n: "snail", b: [0.165, 0.73, 0.075, 0.05] },
        { n: "ducks", b: [0.38, 0.51, 0.14, 0.085] },
        { n: "rainbow", b: [0.7, 0.15, 0.16, 0.09] },
        { n: "blue butterfly", b: [0.5, 0.195, 0.04, 0.04] },
        { n: "pine cones", b: [0.565, 0.77, 0.085, 0.08] },
        { n: "strawberries", b: [0.055, 0.85, 0.08, 0.1] },
        { n: "rabbits", b: [0.675, 0.46, 0.15, 0.11] }
      ]
    },
    {
      id: "jungle-temple",
      name: "Jungle Temple",
      objects: [
        { n: "parrot", b: [0.17, 0.03, 0.1, 0.17] },
        { n: "monkeys", b: [0.13, 0.2, 0.09, 0.27] },
        { n: "toucan", b: [0.82, 0.2, 0.09, 0.1] },
        { n: "sloth", b: [0.84, 0.305, 0.13, 0.085] },
        { n: "stone elephant", b: [0.645, 0.305, 0.155, 0.13] },
        { n: "stone jaguar", b: [0.25, 0.29, 0.155, 0.14] },
        { n: "broken pillar", b: [0.705, 0.485, 0.075, 0.1] },
        { n: "backpack", b: [0.25, 0.6, 0.1, 0.08] },
        { n: "lantern", b: [0.488, 0.6, 0.035, 0.065] },
        { n: "canoe", b: [0.02, 0.645, 0.27, 0.13] },
        { n: "turtle", b: [0.855, 0.69, 0.125, 0.065] },
        { n: "dragonfly", b: [0.705, 0.755, 0.055, 0.04] }
      ]
    },
    {
      id: "kids-bedroom",
      name: "Kid's Bedroom",
      objects: [
        { n: "toy robot", b: [0.055, 0.225, 0.045, 0.065] },
        { n: "drum", b: [0.1, 0.24, 0.06, 0.05] },
        { n: "toy castle", b: [0.08, 0.15, 0.095, 0.065] },
        { n: "football", b: [0.06, 0.355, 0.07, 0.06] },
        { n: "kite", b: [0.17, 0.33, 0.08, 0.085] },
        { n: "globe", b: [0.66, 0.31, 0.07, 0.07] },
        { n: "desk lamp", b: [0.53, 0.265, 0.09, 0.11] },
        { n: "planet mobile", b: [0.43, 0.015, 0.15, 0.135] },
        { n: "toy train", b: [0.38, 0.515, 0.12, 0.04] },
        { n: "rag doll", b: [0.12, 0.505, 0.085, 0.115] },
        { n: "crown", b: [0.69, 0.703, 0.08, 0.06] },
        { n: "skipping rope", b: [0.165, 0.86, 0.15, 0.13] }
      ]
    }
  ]
};
