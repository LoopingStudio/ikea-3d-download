# ikea-3d-download

Cet outil télécharge le modèle 3D d'un produit IKEA au format glTF/GLB standard, que Blender, three.js, Godot, Unreal et les autres applications glTF 2.0 savent ouvrir. Il sert à aménager une pièce, à préparer un rendu ou à meubler un plan en 3D.

```sh
npx -y github:LoopingStudio/ikea-3d-download https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/
```

```
pax-caisson-darmoire-blanc-80458207.glb  99.8 × 58.2 × 236.4 cm (W × D × H)
```

Dans la sortie, W × D × H signifie largeur × profondeur × hauteur.

[English version](README.md), qui contient la documentation complète.

## À quoi ça sert

Le bouton « Visualiser en 3D » des pages produit IKEA charge un modèle que la plupart des logiciels n'ouvrent pas, parce que sa géométrie et ses textures sont compressées (Draco et WebP). L'outil récupère ce modèle et le réécrit en GLB simple : géométrie décompressée et textures en JPEG. Le résultat est le même qu'avec le mode « Compatible » du script [IKEA 3D Model Download Button](https://github.com/apinanaivot/IKEA-3D-Model-Download-Button), mais sans navigateur, donc scriptable et utilisable par un agent IA.

## Installation

Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

- **Sans rien installer :** `npx -y github:LoopingStudio/ikea-3d-download <lien>`
- **Pour avoir la commande `ikea-3d` :** `npm install -g github:LoopingStudio/ikea-3d-download`

## Exemples

```sh
# un produit, dans le dossier courant
ikea-3d https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/

# plusieurs produits, dans un dossier, en centimètres
ikea-3d 804.582.07 s49176074 -c fr -l fr -o modeles --units cm

# une liste de liens ou de références, une par ligne
ikea-3d -o modeles < liste.txt

# chercher en français, puis télécharger ce qui a un modèle 3D
ikea-3d search "commode" -c fr -l fr
ikea-3d 60599350 -c fr -l fr -o modeles

# vérifier sans rien télécharger
ikea-3d info 80458207 -c fr -l fr
```

## Avec une app d'IA (serveur MCP)

`ikea-3d mcp` lance un serveur MCP local. Une fois qu'il est ajouté à l'app, l'IA cherche et télécharge les modèles toute seule, sans terminal. Ça marche dans Claude Desktop (chat compris), Claude Code, Cursor, VS Code, Codex et toute app compatible MCP. Les modèles vont dans `~/Downloads/ikea-3d`.

**Claude Desktop :** ouvrez Réglages › Développeur › Modifier la configuration, ajoutez le bloc ci-dessous, puis quittez et relancez l'app.

```json
{
  "mcpServers": {
    "ikea-3d": {
      "command": "npx",
      "args": ["-y", "github:LoopingStudio/ikea-3d-download", "mcp"]
    }
  }
}
```

**Claude Code :**

```sh
claude mcp add -s user ikea-3d -- npx -y github:LoopingStudio/ikea-3d-download mcp
```

Ensuite, il suffit de demander, par exemple : *« Trouve une BILLY blanche de 80 cm et une commode blanche 4 tiroirs, et télécharge leurs modèles 3D dans un dossier chambre. »*

Pour changer de dossier, ajoutez `"-o", "/mon/dossier"` après `"mcp"`. La configuration des autres apps est dans le [README anglais](README.md#mcp-server).

## Options principales

| Option | Effet |
| --- | --- |
| `-o, --out <dossier>` | Dossier de sortie. |
| `-n, --name <nom>` | Nom du fichier, sans l'extension. |
| `-f, --format glb\|gltf` | `glb` donne un seul fichier ; `gltf` écrit des fichiers séparés. |
| `-t, --textures jpeg\|png\|webp\|keep` | Format des textures. |
| `-u, --units m\|cm\|mm\|in` | Unité du modèle (le mètre par défaut). |
| `--keep-draco` | Garde la compression Draco : fichiers plus petits, mais moins de logiciels les ouvrent. |
| `--dry-run` | Vérifie seulement qu'un modèle existe. |
| `--json` | Sortie JSON, pour les scripts et les agents. |
| `-c, --country` / `-l, --lang` | Site IKEA utilisé pour les noms et la recherche, par exemple `fr` et `fr`. |

`ikea-3d --help` affiche la liste complète.

## En cas de problème

- **« no 3D model » ou `NO_MODEL` :** IKEA n'a pas de modèle pour cet article. Cherchez un article proche marqué `3D` avec `ikea-3d search`.
- **Le fichier porte seulement le numéro :** ajoutez `-c fr -l fr` pour que l'outil trouve le nom du produit sur le site français, ou choisissez le nom avec `--name`.
- **L'app d'IA ne trouve pas `npx` :** c'est fréquent sur Mac quand Node.js est installé avec nvm. Remplacez `"npx"` par son chemin complet, que donne `which npx`.

Les autres cas sont détaillés dans la section [Troubleshooting](README.md#troubleshooting) du README anglais.

## Limites

Seuls les produits qui ont le bouton « Visualiser en 3D » ont un modèle. L'adresse des modèles n'est pas une API officielle : si IKEA la change, l'outil ne fonctionnera plus jusqu'à sa mise à jour.

## Mentions légales

Ce projet n'est pas affilié à IKEA. IKEA est une marque d'Inter IKEA Systems B.V.

Le code est sous licence MIT. **Les modèles 3D ne le sont pas :** ils appartiennent à IKEA. Utilisez-les pour vos propres projets, par exemple aménager votre logement, mais ne les redistribuez pas, ne les revendez pas et ne les publiez pas.
