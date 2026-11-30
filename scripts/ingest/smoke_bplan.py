"""Live smoke test of the zoning data path, mirroring src/lib/zoning.ts:
bbox candidates from D1 (onesense-zoning), point-in-polygon against the R2
geometry, then Festsetzungen for content plans. Read-only."""
import json
import os
import subprocess
import sys

import boto3
from shapely.geometry import Point, shape

REPO = sys.argv[1]
s3 = boto3.client(
    "s3",
    endpoint_url=f"https://{os.environ['CLOUDFLARE_ACCOUNT_ID']}.r2.cloudflarestorage.com",
    aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
    aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    region_name="auto",
)


def d1(sql: str):
    out = subprocess.run(
        ["npx", "wrangler", "d1", "execute", "onesense-zoning", "--remote", "--json",
         "--command", sql],
        cwd=REPO, capture_output=True, text=True, check=True,
    ).stdout
    return json.loads(out)[0]["results"]


def inside(key: str, pt: Point) -> bool:
    obj = s3.get_object(Bucket="onesense-geo", Key=key)
    return shape(json.loads(obj["Body"].read())["geometry"]).contains(pt)


POINTS = {
    "Hamburg-Ottensen (street inside a plan)": (53.5527, 9.9269),
    "Hamburg zone A": (53.557963, 9.930294),
    "Hamburg zone B": (53.631246, 10.166122),
    "Hamburg zone C": (53.579194, 10.05441),
    "Magdeburg-Stadtfeld": (52.1279, 11.6055),
    "Köln-Ehrenfeld": (50.9497, 6.9170),
    "München-Riem (BY)": (48.1314, 11.6940),
    "Haar Schulgelände (BY, RIWA)": (48.1092, 11.73013),
    "Traunreut Süd II (BY, RIWA)": (47.95655, 12.5943),
    "Miesbach-West (BY, RIWA)": (47.79147, 11.82376),
    "Hannover-List (NI, no plan at this point)": (52.3934, 9.7537),
    "Hannover-Hainholz B-Plan 696 (NI)": (52.4072, 9.7117),
    "Langenhagen B-Plan 1b (NI)": (52.4368, 9.7365),
    "Garbsen 01_23 (NI)": (52.4127, 9.6121),
    "Lehrte 00_21 Bahnhofstraße-Nord (NI)": (52.3771, 9.9716),
    "Pattensen 108A (NI)": (52.2690, 9.7637),
    "Hemmingen Nr. 70 (NI)": (52.32003, 9.73338),
    "Neustadt a. Rbge. Innenstadt (NI)": (52.5047, 9.4600),
    "Braunschweig VO20 (NI)": (52.28710, 10.59418),
    "Hildesheim Innenstadt (NI)": (52.1515, 9.9510),
    "Laatzen Ahornstraße (NI)": (52.3036, 9.8072),
    "Burgwedel 009 (NI)": (52.4967, 9.8366),
    "Osnabrück 311 Ekelskamp (NI)": (52.2795, 8.1540),
    "Göttingen Innenstadt (NI)": (51.5330, 9.9445),
    "Wolfsburg Velstove-Süd I (NI)": (52.4766, 10.8195),
    "Celle (NI)": (52.6340, 10.0560),
    "Salzgitter Git 005 (NI)": (52.0365, 10.3500),
    "Oldenburg Innenstadt (NI)": (53.1410, 8.2140),
    "Goslar 001.b (NI)": (51.9262, 10.4580),
    "Wolfenbüttel (NI)": (52.1662, 10.4858),
    "Cuxhaven Sahlenburg 014_02 (NI)": (53.86383, 8.63496),
    "Stade 213 Freiburger Straße (NI)": (53.60631, 9.47467),
    "Delmenhorst 343 Oldenburger Str. (NI)": (53.04872, 8.60772),
    "Horneburg 0029 (NI, Landkreis Stade)": (53.50763, 9.59357),
    "Nordhorn BPL 002 Südstroot (NI)": (52.41681, 7.06356),
    "Wilhelmshaven B-Plan 24 (NI)": (53.54426, 8.12325),
    "Emden D 84 (NI)": (53.3774, 7.21192),
    "Lingen (Ems) 191 PV westlich Kläranlage (NI)": (52.52677, 7.30045),
    "Leer Bebauungsplan Nr. 1 (NI)": (53.22899, 7.43114),
    "Buxtehude Nr. 114 Orchideenquartier (NI)": (53.48152, 9.68662),
    "Verden B 7-02 II (NI)": (52.91468, 9.21511),
    "Achim B038 (NI)": (53.01793, 9.02846),
    "Rotenburg 005 Hansestraße (NI)": (53.11747, 9.39474),
    "Seevetal Maschen 59 (NI, LK Harburg)": (53.39929, 10.0481),
    "Clenze 100_14_a (NI, LK Lüchow-Dannenberg)": (52.93547, 10.97298),
    "Königslutter 6.2 (NI, LK Helmstedt)": (52.24336, 10.81961),
    "Bergen Sülze Nr. 12 (NI, LK Celle)": (52.76402, 10.03763),
    "Adendorf Nr. 21 (NI, LK Lüneburg)": (53.29041, 10.45627),
    "Cloppenburg BPlan 002 (NI, RIWA)": (52.83754, 8.04156),
    "Soltau 022A (NI, Heidekreis)": (52.98693, 9.82416),
    "Nienburg Vor dem Leintor (NI)": (52.63105, 9.21457),
    "Osterholz-Scharmbeck Meyerhoff (NI)": (53.23128, 8.75321),
    "Krummhörn 1213 (NI, LK Aurich)": (53.43388, 7.09422),
    "Meppen 092-I (NI)": (52.6768, 7.31359),
    "Beverstedt B 012 (NI, LK Cuxhaven)": (53.4395, 8.73661),
    "Frankfurt-Riedberg (HE)": (50.1747, 8.6328),
    "Frankfurt B297 Parkhaus Zoo (HE)": (50.11744, 8.69943),
    "Helsa BP14 Böllenberg (HE, LK Kassel)": (51.25869, 9.72557),
    "Bensheim (HE, GDI-Südhessen)": (49.675, 8.62743),
    "Witzenhausen Im Siester (HE, Nordhessen)": (51.31839, 9.80601),
    "Limeshain 17 Ortsrand Ost (HE, Wetterau)": (50.26056, 9.0068),
    "Künzell (HE, LK Fulda)": (50.51468, 9.72549),
    "Bous (SL)": (49.2750, 6.8060),
    "Nordsee (expect none)": (54.2, 7.5),
}

for label, (lat, lng) in POINTS.items():
    pt = Point(lng, lat)
    cands = d1(
        f"SELECT plan_id, land, name, level, link, geometry_key, municipality FROM bplan_plans "
        f"WHERE minx <= {lng} AND maxx >= {lng} AND miny <= {lat} AND maxy >= {lat} "
        f"ORDER BY (maxx-minx)*(maxy-miny) LIMIT 60"
    )
    hits = [c for c in cands if inside(c["geometry_key"], pt)]
    print(f"\n{label}: {len(cands)} bbox candidates, {len(hits)} containing")
    for h in hits[:3]:
        print(f"  plan {h['name']!r} ({h['municipality']}) level={h['level']} "
              f"link={(h['link'] or '-')[:60]}")
        if h["level"] == "content":
            zones = d1(
                f"SELECT art_der_nutzung, allg_nutzung, grz, gfz, max_floors, geometry_key "
                f"FROM bplan_zones WHERE plan_id = '{h['plan_id']}' "
                f"AND minx <= {lng} AND maxx >= {lng} AND miny <= {lat} AND maxy >= {lat}"
            )
            zin = [z for z in zones if inside(z["geometry_key"], pt)]
            for z in zin[:2]:
                print(f"    zone art={z['art_der_nutzung']} allg={z['allg_nutzung']} "
                      f"GRZ={z['grz']} GFZ={z['gfz']} Z={z['max_floors']}")
            if not zin:
                print("    (point is in the plan but not in a Baugebiets-Teilfläche — e.g. a street)")
