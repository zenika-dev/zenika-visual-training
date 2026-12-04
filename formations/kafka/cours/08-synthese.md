---
numero: 8
titre: Le voyage d'un message
chapitre: Synthèse
resume: Toutes les transformations d'une commande, de l'objet Java à l'objet Java.
duree: 10 min
niveau: Tous niveaux
scene: synthese
---

## Le voyage complet d'une commande

id: voyage · type: recap · court: Voyage · apprendre: Relier toutes les étapes, du send() au commit

Suivez une commande de bout en bout, en **10 stations**. À chaque station, l'encadré montre la **forme exacte** de la donnée :

- **dans le producer** : objet, octets Avro, partition, batch, batch compressé ;
- **dans le cluster** : offset chez le leader, puis réplication et high watermark ;
- **dans le consumer** : fetch, désérialisation, traitement et commit.

Mettez en **Pause** (Espace) pour commenter une station, ou avancez avec **Station suivante**.

Un bon support pour le quiz final : « Qui initie la lecture ? », « Comment l'ordre est-il garanti ? », « La compression, bonne idée ou pas ? »

> [!TIP]
> Le broker ne touche pas au contenu : il range des octets et leur donne un offset. Sérialisation, compression et désérialisation se font dans les clients.
