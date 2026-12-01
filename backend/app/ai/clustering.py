"""
NivaranIQ Python AI Root-Cause Clustering Engine (Pandas + Scikit-learn)
Computes TF-IDF vectors, cosine similarity matrices, and spatial/asset correlation signals.
Correlation and text similarity indicate probable patterns, never proven causation.
"""
from typing import Any, Dict, List
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


def cluster_water_complaints(
    complaints: List[Dict[str, Any]],
    similarity_threshold: float = 0.24,
    min_cluster_size: int = 5,
) -> List[Dict[str, Any]]:
    if not complaints:
        return []

    df = pd.DataFrame(complaints)
    df["combined_text"] = (
        df["title"].fillna("")
        + " "
        + df["description"].fillna("")
        + " "
        + df["location_detail"].fillna("")
        + " "
        + df["category"].fillna("")
    )

    vectorizer = TfidfVectorizer(
        stop_words="english",
        ngram_range=(1, 2),
        min_df=2,
        max_features=2500,
    )
    tfidf_matrix = vectorizer.fit_transform(df["combined_text"])
    sim_matrix = cosine_similarity(tfidf_matrix)

    assigned = set()
    clusters: List[Dict[str, Any]] = []

    for i in range(len(df)):
        if i in assigned:
            continue
        seed = df.iloc[i]
        group_indices = [i]
        sims = []

        for j in range(i + 1, len(df)):
            if j in assigned:
                continue
            cand = df.iloc[j]
            if cand["category"] != seed["category"]:
                continue

            text_sim = float(sim_matrix[i, j])
            ward_bonus = 0.12 if cand["ward_id"] == seed["ward_id"] else 0.0
            asset_bonus = (
                0.16
                if pd.notna(seed.get("asset_id")) and cand.get("asset_id") == seed.get("asset_id")
                else 0.0
            )
            if text_sim >= 0.14 and (text_sim + ward_bonus + asset_bonus) >= similarity_threshold:
                group_indices.append(j)
                sims.append(text_sim)

        if len(group_indices) >= min_cluster_size:
            assigned.update(group_indices)
            sub_df = df.iloc[group_indices]
            top_ward_id = int(sub_df["ward_id"].mode().iloc[0])
            ward_share = float((sub_df["ward_id"] == top_ward_id).mean())
            avg_sim = float(sum(sims) / len(sims)) if sims else 0.42
            confidence = min(0.89, max(0.38, 0.35 * avg_sim * 1.8 + 0.35 * ward_share + 0.30 * min(1.0, len(sub_df) / 22.0)))

            clusters.append(
                {
                    "category": seed["category"],
                    "primary_ward_id": top_ward_id,
                    "complaint_ids": [int(x) for x in sub_df["id"].tolist()],
                    "complaint_count": len(sub_df),
                    "avg_similarity": round(avg_sim, 3),
                    "confidence_score": round(confidence, 3),
                    "disclaimer": "Statistical correlation and text similarity indicate a probable pattern, not proven physical causation.",
                }
            )

    clusters.sort(key=lambda c: c["complaint_count"], reverse=True)
    return clusters
