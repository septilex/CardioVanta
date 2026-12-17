"""Sourced structures of heart anatomy v3: BodyParts3D v4.0 element files (FJ ids) per structure.

Every id here becomes one mesh in heart-anatomy-v3.glb. FMA ids are BodyParts3D's own concept ids. Names follow
Terminologia Anatomica English where the FMA label uses older terms; the original label is kept in `source_label`.
Display names for valve cusps and LV papillary muscles are assigned in build.py from their measured positions
(see `position_named`), because the FMA labels use older attitudinal names.
"""

# id: (layer, category, tissue, display name, [FJ ids], FMA id, source label)
SOURCED = {
    # Layer 1: exterior form (chamber walls)
    "right-atrium": (1, "chamber", "atrium", "Right atrium", ["FJ2439"], "FMA9457", "wall of right atrium"),
    "left-atrium": (1, "chamber", "atrium", "Left atrium", ["FJ2438"], "FMA9531", "wall of left atrium"),
    # The three below are split from FJ2428 (FMA13884 "wall of ventricle") in build.py.
    "left-ventricle": (1, "chamber", "ventricle", "Left ventricle (free wall)", ["FJ2428"], "FMA13884", "wall of ventricle (left part)"),
    "right-ventricle": (1, "chamber", "ventricle", "Right ventricle (free wall)", ["FJ2428"], "FMA13884", "wall of ventricle (right part)"),
    "interventricular-septum": (10, "septum", "ventricle", "Interventricular septum (muscular)", ["FJ2428"], "FMA13884", "wall of ventricle (septal part)"),
    # Split from both atrial walls in build.py (the septal faces of each).
    "interatrial-septum": (10, "septum", "atrium", "Interatrial septum", ["FJ2439", "FJ2438"], "FMA9457 + FMA9531", "walls of right and left atrium (septal parts)"),
    # Layer 2: great vessels
    "ascending-aorta": (2, "great-vessel", "aorta", "Ascending aorta", ["FJ3413"], "FMA3736", "ascending aorta"),
    "aortic-arch": (2, "great-vessel", "aorta", "Arch of aorta", ["FJ3411"], "FMA3768", "arch of aorta"),
    "brachiocephalic-trunk": (2, "great-vessel", "aorta", "Brachiocephalic trunk", ["FJ3417"], "FMA3932", "brachiocephalic artery"),
    "left-common-carotid-artery": (2, "great-vessel", "aorta", "Left common carotid artery", ["FJ3483"], "FMA4058", "left common carotid artery"),
    "left-subclavian-artery": (2, "great-vessel", "aorta", "Left subclavian artery", ["FJ3479"], "FMA4694", "left subclavian artery"),
    "descending-aorta": (2, "great-vessel", "aorta", "Descending aorta (beginning)", ["FJ1931"], "FMA87217", "descending thoracic aorta"),
    "pulmonary-trunk": (2, "great-vessel", "pulmonaryArtery", "Pulmonary trunk", ["FJ2966"], "FMA8612", "pulmonary trunk"),
    "right-pulmonary-artery": (2, "great-vessel", "pulmonaryArtery", "Right pulmonary artery", ["FJ3019"], "FMA50872", "right pulmonary artery"),
    "left-pulmonary-artery": (2, "great-vessel", "pulmonaryArtery", "Left pulmonary artery", ["FJ2924"], "FMA50873", "left pulmonary artery"),
    "superior-vena-cava": (2, "great-vessel", "vena", "Superior vena cava", ["FJ3645"], "FMA4720", "superior vena cava"),
    "inferior-vena-cava": (2, "great-vessel", "vena", "Inferior vena cava (thoracic end)", ["FJ3441"], "FMA10951", "inferior vena cava"),
    "right-superior-pulmonary-vein": (2, "great-vessel", "pulmonaryVein", "Right superior pulmonary vein", ["FJ3020"], "FMA49914", "right superior pulmonary vein"),
    "right-inferior-pulmonary-vein": (2, "great-vessel", "pulmonaryVein", "Right inferior pulmonary vein", ["FJ3040"], "FMA49911", "right inferior pulmonary vein"),
    "left-superior-pulmonary-vein": (2, "great-vessel", "pulmonaryVein", "Left superior pulmonary vein", ["FJ2925", "FJ2933"], "FMA49916", "left superior pulmonary vein"),
    "left-inferior-pulmonary-vein": (2, "great-vessel", "pulmonaryVein", "Left inferior pulmonary vein", ["FJ2944", "FJ2950", "FJ2955"], "FMA49913", "left inferior pulmonary vein"),
    # Layer 3: coronary arteries
    "left-main-coronary-artery": (3, "coronary-artery", "coronaryArtery", "Left main coronary artery", ["FJ2737"], "FMA3855", "trunk of left coronary artery"),
    "left-anterior-descending-artery": (3, "coronary-artery", "coronaryArtery", "Left anterior descending artery", ["FJ2631"], "FMA74912", "trunk of anterior interventricular branch of left coronary artery"),
    "diagonal-branches": (3, "coronary-artery", "coronaryArtery", "Diagonal branches", ["FJ2633", "FJ2634", "FJ2635", "FJ2636", "FJ2637", "FJ2638", "FJ2639", "FJ2640", "FJ2642", "FJ2648"], "FMA3860", "diagonal branch of anterior descending branch of left coronary artery"),
    "lad-right-ventricular-branches": (3, "coronary-artery", "coronaryArtery", "Right ventricular branches of the LAD", ["FJ2632", "FJ2645", "FJ2646", "FJ2641", "FJ2647"], "FMA3870", "right anterior branches of anterior interventricular branch of left coronary artery"),
    "lad-conus-branch": (3, "coronary-artery", "coronaryArtery", "Left conus branch (from the LAD)", ["FJ2643", "FJ2644"], "FMA3868", "conus branch of anterior interventricular branch of left coronary artery"),
    "septal-perforators": (3, "coronary-artery", "coronaryArtery", "Septal perforators (from the LAD)", ["FJ2732", "FJ2733", "FJ2734"], "FMA3892", "septal branch of anterior interventricular artery"),
    "circumflex-artery": (3, "coronary-artery", "coronaryArtery", "Circumflex artery", ["FJ2649"], "FMA3895", "circumflex branch of left coronary artery"),
    "obtuse-marginal-branches": (3, "coronary-artery", "coronaryArtery", "Obtuse marginal branches (from the circumflex)", ["FJ2650", "FJ2651", "FJ2652", "FJ2653", "FJ2654"], "FMA3895", "circumflex branch of left coronary artery"),
    "right-coronary-artery": (3, "coronary-artery", "coronaryArtery", "Right coronary artery", ["FJ2723"], "FMA3802", "trunk of right coronary artery"),
    "right-conus-artery": (3, "coronary-artery", "coronaryArtery", "Conus branch (from the RCA)", ["FJ2670", "FJ2676"], "FMA3807", "right conus artery"),
    "rca-anterior-ventricular-branches": (3, "coronary-artery", "coronaryArtery", "Anterior right ventricular branches", ["FJ2671", "FJ2673", "FJ2677"], "FMA3815", "first anterior ventricular branch of right coronary artery"),
    "acute-marginal-artery": (3, "coronary-artery", "coronaryArtery", "Acute marginal (right marginal) artery", ["FJ2667", "FJ2668", "FJ2672", "FJ2674", "FJ2675"], "FMA3818", "marginal branch of right coronary artery"),
    "posterior-descending-artery": (3, "coronary-artery", "coronaryArtery", "Posterior descending artery", ["FJ2692", "FJ2693", "FJ2694", "FJ2695", "FJ2696", "FJ2697", "FJ2698", "FJ2699", "FJ2700"], "FMA3840", "posterior interventricular branch of right coronary artery"),
    "pda-septal-branches": (3, "coronary-artery", "coronaryArtery", "Septal branches of the PDA", ["FJ2735", "FJ2736"], "FMA3845", "septal branch of right posterior interventricular artery"),
    "posterolateral-branches": (3, "coronary-artery", "coronaryArtery", "Posterolateral (posterior LV) branches of the RCA", ["FJ2714", "FJ2715", "FJ2716", "FJ2717", "FJ2718", "FJ2719", "FJ2720", "FJ2721", "FJ2722"], "FMA3837", "first posterior ventricular branch of right coronary artery"),
    # Layer 4: cardiac veins
    "coronary-sinus": (4, "cardiac-vein", "cardiacVein", "Coronary sinus", ["FJ2655"], "FMA4706", "coronary sinus"),
    "great-cardiac-vein": (4, "cardiac-vein", "cardiacVein", "Great cardiac vein", ["FJ2656"], "FMA4707", "great cardiac vein"),
    "anterior-interventricular-vein": (4, "cardiac-vein", "cardiacVein", "Anterior interventricular vein", ["FJ2657", "FJ2658", "FJ2659", "FJ2660", "FJ2661", "FJ2662", "FJ2663", "FJ2664", "FJ2665"], "FMA66403", "anterior interventricular vein"),
    "left-marginal-vein": (4, "cardiac-vein", "cardiacVein", "Left marginal vein", ["FJ2703", "FJ2704", "FJ2705"], "FMA4708", "left marginal vein"),
    "posterior-vein-of-left-ventricle": (4, "cardiac-vein", "cardiacVein", "Posterior vein of the left ventricle", ["FJ2701", "FJ2702", "FJ2706", "FJ2707", "FJ2708", "FJ2709", "FJ2710", "FJ2711", "FJ2712", "FJ2713"], "FMA4712", "posterior vein of left ventricle"),
    "middle-cardiac-vein": (4, "cardiac-vein", "cardiacVein", "Middle cardiac vein", ["FJ2678", "FJ2679", "FJ2680", "FJ2681", "FJ2682", "FJ2683", "FJ2684", "FJ2685", "FJ2686", "FJ2687", "FJ2688", "FJ2689", "FJ2690", "FJ2691"], "FMA4713", "middle cardiac vein"),
    "small-cardiac-vein": (4, "cardiac-vein", "cardiacVein", "Small cardiac vein", ["FJ2724", "FJ2731"], "FMA4714", "small cardiac vein"),
    "right-marginal-vein": (4, "cardiac-vein", "cardiacVein", "Right marginal vein", ["FJ2727", "FJ2728", "FJ2729"], "FMA4716", "right marginal vein"),
    "anterior-cardiac-veins": (4, "cardiac-vein", "cardiacVein", "Anterior cardiac veins", ["FJ2725", "FJ2730"], "FMA76767", "anterior cardiac vein"),
    # Layers 6 and 8: papillary muscles (display names by position, build.py)
    "rv-anterior-papillary-muscle": (6, "internal", "papillary", "Anterior papillary muscle (RV)", ["FJ2419"], "FMA7260", "anterior papillary muscle of right ventricle"),
    "rv-posterior-papillary-muscle": (6, "internal", "papillary", "Posterior papillary muscle (RV)", ["FJ2430"], "FMA7261", "posterior papillary muscle of right ventricle"),
    "rv-septal-papillary-muscle": (6, "internal", "papillary", "Septal papillary muscle (RV)", ["FJ2437"], "FMA7262", "septal papillary muscle of right ventricle"),
    "lv-papillary-muscle-a": (8, "internal", "papillary", "LV papillary muscle (FJ2418)", ["FJ2418"], "FMA7265", "anterolateral head of lateral papillary muscle of left ventricle"),
    "lv-papillary-muscle-b": (8, "internal", "papillary", "LV papillary muscle (FJ2429)", ["FJ2429"], "FMA7264", "lateral papillary muscle of left ventricle"),
    # Layers 6 and 8: atrioventricular leaflets (BodyParts3D models each leaflet with its chordae fused to it)
    "tricuspid-anterior-leaflet": (6, "valve", "valve", "Tricuspid valve: anterior leaflet", ["FJ2421"], "FMA7238", "anterior leaflet of tricuspid valve"),
    "tricuspid-posterior-leaflet": (6, "valve", "valve", "Tricuspid valve: posterior leaflet", ["FJ2433"], "FMA7239", "posterior leaflet of tricuspid valve"),
    "tricuspid-septal-leaflet": (6, "valve", "valve", "Tricuspid valve: septal leaflet", ["FJ2436"], "FMA7240", "septal leaflet of tricuspid valve"),
    "mitral-anterior-leaflet": (8, "valve", "valve", "Mitral valve: anterior leaflet", ["FJ2420"], "FMA7242", "anterior leaflet of mitral valve"),
    "mitral-posterior-leaflet": (8, "valve", "valve", "Mitral valve: posterior leaflet", ["FJ2432"], "FMA7243", "posterior leaflet of mitral valve"),
    # Layer 9: semilunar cusps (display names by position, build.py)
    "aortic-cusp-a": (9, "valve", "valve", "Aortic cusp (FJ2435)", ["FJ2435"], "FMA7253", "anterior cusp of aortic valve"),
    "aortic-cusp-b": (9, "valve", "valve", "Aortic cusp (FJ2426)", ["FJ2426"], "FMA7254", "left posterior cusp of aortic valve"),
    "aortic-cusp-c": (9, "valve", "valve", "Aortic cusp (FJ2431)", ["FJ2431"], "FMA7252", "right posterior cusp of aortic valve"),
    "pulmonary-cusp-a": (9, "valve", "valve", "Pulmonary cusp (FJ2434)", ["FJ2434"], "FMA7249", "right anterior cusp of pulmonary valve"),
    "pulmonary-cusp-b": (9, "valve", "valve", "Pulmonary cusp (FJ2417)", ["FJ2417"], "FMA7247", "left anterior cusp of pulmonary valve"),
    "pulmonary-cusp-c": (9, "valve", "valve", "Pulmonary cusp (FJ2427)", ["FJ2427"], "FMA7250", "posterior cusp of pulmonary valve"),
}

# Blood-pool meshes: used only as measuring references (wall split, landmarks), never exported.
CAVITIES = {"lv": "FJ2422", "rv": "FJ2423", "ra": "FJ2424", "la": "FJ2425"}
