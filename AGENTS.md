# Skyline Astro
Lire SPECIFICATIONS.md et README.md. Répondre en français. Préserver le fonctionnement statique sans serveur applicatif, avec IGN comme seule source géographique. Garder les calculs numériques en Rust. Tester les modifications avec cargo test et les tests JS du README. Séparer explicitement essais synthétiques et mesures IGN. Ne jamais combler une lacune par une altitude nulle.

Architecture raster prioritaire. Un MNT ponctuel par position, MNS absolu en Lambert-93 par niveaux, jamais de MNH. Conserver les calculs en Rust/WASM et l’accès direct depuis le navigateur. Les profils linéaires servent uniquement aux diagnostics. Distinguer les exigences de SPECIFICATIONS.md des résultats expérimentaux consignés dans README.md.

Ne jamais publier de position personnelle, y compris dans les exemples, tests, exports et emprises projetées. Laisser les coordonnées vides et attendre une action explicite au démarrage.
