import { MaterialType } from "@/types";

/**
 * Normalizes brand name for strict Turkish-aware case-insensitive and whitespace comparison:
 * "  SULTAN   SU " -> "sultan su"
 * "İZMİR" -> "izmir"
 * "ILGAZ" -> "ılgaz"
 */
export function normalizeBrandName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr-TR");
}

const EXPLICIT_PLASTIC_MARKERS = ["pet", "plastik"];

const EXPLICIT_GLASS_MARKERS = ["cam", "maden", "soda", "gazoz", "minera"];

const KNOWN_PLASTIC_BRANDS = [
  "fuska",
  "fuksa",
  "sultan",
  "çobanpınar",
  "çoban pınar",
  "cobanpinar",
  "coban pinar",
  "kuzeyden",
  "abant",
  "sırmakeş",
  "sirmakes",
  "erikli",
  "assu",
  "damla",
  "munzur",
  "pepsi",
  "fusetea",
  "fuse tea",
  "ice tea",
  "lipton",
  "coca cola",
  "cocacola",
  "cococola",
  "fanta",
  "sprite",
  "fruko",
  "yedigün",
  "yedigun",
  "hayat",
  "saka",
  "hamidiye",
  "buzdağı",
  "buzdagi",
  "pınar",
  "pinar",
  "nestle",
  "pure life",
  "taşkesti",
  "taskesti",
  "korusu",
  "marsu",
  "kardelen",
  "gürpınar",
  "gurpinar",
  "elmacık",
  "elmacik",
  "dağdelen",
  "dagdelen",
  "ovapınar",
  "ovapinar",
  "javsu",
  "kalabak",
  "madran",
  "şekerpınar",
  "sekerpinar",
  "sırma su",
  "sirma su",
  "özkaynak su",
  "ozkaynak su",
  "uludağ su",
  "uludag su",
];

const KNOWN_GLASS_BRANDS = [
  "beypazarı",
  "beypazari",
  "avşar",
  "avsar",
  "ayşar",
  "aysar",
  "kızılay",
  "kizilay",
  "kınık",
  "kinik",
  "niğde",
  "nigde",
  "inişdibi",
  "inisdibi",
  "freşa",
  "fresa",
  "sarıkız",
  "sarikiz",
  "kula",
  "akmina",
  "çamlıca",
  "camlica",
  "uludağ",
  "uludag",
  "sırma",
  "sirma",
  "özkaynak",
  "ozkaynak",
];

export function detectMaterialFromName(name: string): MaterialType | null {
  const norm = normalizeBrandName(name);
  if (!norm) return null;

  if (EXPLICIT_PLASTIC_MARKERS.some((kw) => norm.includes(kw))) {
    return "plastic";
  }

  if (EXPLICIT_GLASS_MARKERS.some((kw) => norm.includes(kw))) {
    return "glass";
  }

  if (KNOWN_PLASTIC_BRANDS.some((kw) => norm.includes(kw))) {
    return "plastic";
  }

  if (KNOWN_GLASS_BRANDS.some((kw) => norm.includes(kw))) {
    return "glass";
  }

  return null;
}
