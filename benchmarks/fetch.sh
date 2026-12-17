#!/bin/sh
# Essai réseau explicite, sans écrasement des données d'une exécution précédente.
set -eu
dir=$(mktemp -d)
curl -fsS --max-time 60 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?resource=ign_lidar_hd_mnt_multi_wld&lon=4.832&lat=45.7578&measures=false&indent=false&zonly=true' -o "$dir/mnt.json"
MNT=$(node -p 'require(process.argv[1]).elevations[0]' "$dir/mnt.json")
export MNT
base='https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93&STYLES=&CRS=EPSG:2154&BBOX=842145,6518979,842645,6519479'
for n in 1000 250 125; do
  curl -fsS --max-time 60 "$base&WIDTH=$n&HEIGHT=$n&FORMAT=image/x-bil%3Bbits%3D32" -o "$dir/$n.bil"
done
curl -fsS --max-time 60 "$base&WIDTH=1000&HEIGHT=1000&FORMAT=image/geotiff" -o "$dir/check.tif"
echo "$dir"
node benchmarks/aggregation.mjs "$dir/1000.bil" "$dir/250.bil" "$dir/125.bil" "$@"
