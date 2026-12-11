import type { MetadataRoute } from "next";

type ManifestWithShareTarget = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method: string;
    params: {
      title?: string;
      text?: string;
      url?: string;
    };
  };
};

export default function manifest(): ManifestWithShareTarget {
  return {
    name: "MEMO·MT — Memoria Personale",
    short_name: "MEMO·MT",
    description: "Archivio personale intelligente con ricerca istantanea e timeline eventi.",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F1EA",
    theme_color: "#E2AD44",
    share_target: {
      action: "/",
      method: "GET",
      params: {
        title: "share_title",
        text: "share_text",
        url: "share_url",
      },
    },
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
