export interface MovieDirector {
  tmdbId: number;
  name: string;
}

export interface MovieCastMember {
  tmdbId: number;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface MovieCredits {
  directors: MovieDirector[];
  cast: MovieCastMember[];
}

export interface MovieWatchProvider {
  providerId: number;
  providerName: string;
  logoPath: string | null;
  displayPriority: number;
}

export interface MovieWatchProviders {
  flatrate: MovieWatchProvider[];
  rent: MovieWatchProvider[];
  buy: MovieWatchProvider[];
  free: MovieWatchProvider[];
}

export type BackgroundJobProgress =
  | {
      type: "letterboxd_import";
      processedRows: number;
      totalRows: number;
    }
  | {
      type: "recommendation_refresh";
      stage: "profiling" | "generating" | "resolving" | "saving";
    };

export type BackgroundJobResultSummary =
  | {
      type: "letterboxd_import";
      matchedCount: number;
      unmatchedCount: number;
      skippedCount: number;
    }
  | {
      type: "recommendation_refresh";
      generatedCount: number;
      resolvedCount: number;
      droppedCount: number;
    };
