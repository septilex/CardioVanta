"""
The coronary arteries and cardiac veins as two trees: for every branch, the structure it belongs to, what it springs from
or drains into, and its course. Right dominant: the right coronary artery gives the posterior descending artery and goes on
to the back of the left ventricle.

T(mesh, a, b) is the middle line of a BodyParts3D vessel (already carried to the reshaped heart) from near a to near b.
Plain points fill the gaps between its pieces and the vessels BodyParts3D lacks (marked "constructed" in the registry).
Millimetres, Blender axes (+X body-left, +Y posterior, +Z superior). Order in a branch: from its root to its tip.

  arteries  https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-arterial-anatomy.shtml
  veins     https://www.vhlab.umn.edu/atlas/coronary-system-tutorial/coronary-venous-anatomy.shtml
            https://pmc.ncbi.nlm.nih.gov/articles/PMC12861964/ (oblique vein, anterior cardiac veins)
"""


class T:
    def __init__(self, mesh, a, b):
        self.mesh, self.a, self.b = mesh, a, b


LM, LAD, DIA, LRV, LCO, SEP = "left-main-coronary-artery", "left-anterior-descending-artery", "diagonal-branches", "lad-right-ventricular-branches", "lad-conus-branch", "septal-perforators"
LCX, OM, RCA, CON, RVB, AM = "circumflex-artery", "obtuse-marginal-branches", "right-coronary-artery", "right-conus-artery", "rca-anterior-ventricular-branches", "acute-marginal-artery"
PDA, PSE, PLB, SAN, AVN = "posterior-descending-artery", "pda-septal-branches", "posterolateral-branches", "sinoatrial-nodal-artery", "atrioventricular-nodal-artery"
CS, GCV, AIV, LMV, PVL, MCV = "coronary-sinus", "great-cardiac-vein", "anterior-interventricular-vein", "left-marginal-vein", "posterior-vein-of-left-ventricle", "middle-cardiac-vein"
SCV, RMV, ACV, OBL = "small-cardiac-vein", "right-marginal-vein", "anterior-cardiac-veins", "oblique-vein-of-left-atrium"

# id, structure, parent id, course, radius at root, radius at tip, how it lies:
#   "surface": on the muscle or in its groove; "deep": where the source has it, only kept clear of its neighbours;
#   "inside": within the wall
ARTERIES = [
    ("lm", LM, "aorta", [T(LM, (1, 1, 27), (11, -3, 27))], 2.3, 2.15, "deep"),
    ("lad", LAD, "lm", [T(LAD, (12, -1, 27), (47, -33, -49))], 2.0, 0.65, "deep 34"),
    ("lcx", LCX, "lm", [(13, -2, 26), (20, 6, 23), (28, 14, 16), (34, 24, 6), (35, 30, -4), (29, 36, -13), (17, 38, -22)], 1.8, 0.4, "deep 14"),
    ("rca", RCA, "aorta", [T(RCA, (-17, -14, 15), (1, 29, -35))], 2.1, 1.25, "deep 8"),
    ("d1", DIA, "lad", [T(DIA, (29, -25, 10), (60, -12, -33))], 1.1, 0.4, "surface"),
    ("d1a", DIA, "d1", [T(DIA, (46, -21, 6), (59, 2, -17))], 0.75, 0.35, "surface"),
    ("d2", DIA, "lad", [T(DIA, (34, -41, -7), (44, -43, -13)), (50, -39, -24), (55, -35, -36), (56, -28, -43)], 1.0, 0.38, "surface"),
    ("d3", DIA, "lad", [(41, -45, -26), (48, -43, -33), (54, -38, -40), (55, -32, -45)], 0.75, 0.33, "surface"),
    ("rv1", LRV, "lad", [T(LRV, (32, -33, 2), (25, -50, -13))], 0.7, 0.33, "surface"),
    ("rv2", LRV, "lad", [T(LRV, (35, -42, -12), (22, -50, -36))], 0.7, 0.33, "surface"),
    ("rv3", LRV, "lad", [T(LRV, (38, -46, -27), (35, -39, -48))], 0.6, 0.33, "surface"),
    ("lco", LCO, "lad", [T(LCO, (28, -23, 12), (16, -50, 1))], 0.8, 0.35, "surface"),
    ("lcoa", LCO, "lco", [T(LCO, (23, -42, 6), (11, -49, 6))], 0.5, 0.32, "surface"),
    ("s1", SEP, "lad", [(30, -27, 7), (25, -24, 3), (20, -19, -4)], 0.75, 0.32, "inside"),
    ("s2", SEP, "lad", [(33, -35, 0), (28, -31, -6), (22, -25, -13)], 0.65, 0.32, "inside"),
    ("s3", SEP, "lad", [(36, -41, -9), (31, -36, -14), (25, -30, -21)], 0.6, 0.32, "inside"),
    ("s4", SEP, "lad", [(38, -45, -19), (34, -40, -23), (29, -34, -28)], 0.5, 0.32, "inside"),
    ("om1", OM, "lcx", [(34, 33, -7), T(LCX, (39, 31, -11), (57, 7, -14)), T(LCX, (59, 2, -28), (57, -7, -39))], 1.2, 0.4, "surface"),
    ("om2", OM, "lcx", [(27, 36, -11), T(LCX, (35, 32, -10), (41, 27, -28))], 0.9, 0.38, "surface"),
    ("om1a", OM, "om1", [T(LCX, (46, 25, -18), (49, 15, -32))], 0.65, 0.34, "surface"),
    ("con", CON, "rca", [T(CON, (-15, -33, 25), (8, -48, 9))], 0.85, 0.35, "surface"),
    ("cona", CON, "con", [T(CON, (-2, -43, 18), (12, -43, 18))], 0.5, 0.32, "surface"),
    ("san", SAN, "rca", [(-18, -22, 22), (-23, -14, 27), (-29, -7, 32), "sa-node"], 0.7, 0.35, "surface"),
    ("rvb", RVB, "rca", [T(RVB, (-19, -40, 10), (9, -55, -14))], 0.9, 0.35, "surface"),
    ("rvba", RVB, "rvb", [T(RVB, (-6, -52, -5), (18, -53, -14))], 0.55, 0.32, "surface"),
    ("am", AM, "rca", [T(AM, (-32, -39, -16), (11, -49, -40)), (22, -46, -45)], 1.15, 0.38, "surface"),
    ("ama", AM, "am", [T(AM, (-3, -52, -31), (18, -49, -38))], 0.6, 0.33, "surface"),
    ("pda", PDA, "rca", [T(PDA, (-15, -1, -36), (40, -16, -51))], 1.3, 0.45, "surface"),
    ("pdaa", PDA, "pda", [T(PDA, (2, -8, -45), (18, -33, -50))], 0.6, 0.33, "surface"),
    ("pdab", PDA, "pda", [T(PDA, (1, -1, -43), (16, 0, -47))], 0.6, 0.33, "surface"),
    ("ps1", PSE, "pda", [(-8, -2, -40), (-7, -1, -33), (-5, -2, -26)], 0.5, 0.3, "inside"),
    ("ps2", PSE, "pda", [(2, -6, -44), (4, -8, -37), (6, -10, -30)], 0.5, 0.3, "inside"),
    ("ps3", PSE, "pda", [(13, -12, -47), (15, -15, -41), (17, -18, -35)], 0.45, 0.3, "inside"),
    ("pl", PLB, "rca", [T(PLB, (0, 28, -34), (50, -11, -47))], 1.15, 0.38, "surface"),
    ("pla", PLB, "pl", [T(PLB, (7, 27, -38), (23, 34, -33))], 0.6, 0.33, "surface"),
    ("plb", PLB, "pl", [T(PLB, (26, 16, -45), (26, 3, -49))], 0.6, 0.33, "surface"),
    ("plc", PLB, "pl", [T(PLB, (34, 12, -46), (46, 14, -38))], 0.6, 0.33, "surface"),
    ("avn", AVN, "rca", [(-12, 6, -33), "av-node"], 0.55, 0.32, "inside"),
]
VEINS = [
    ("cs", CS, "right atrium", [(-22.5, 9.6, -20.3), (-18.5, 11, -22.5), T(CS, (-14, 13.5, -25.8), (22, 39, -13))], 3.7, 2.7, "deep 10"),
    ("gcv", GCV, "cs", [(23, 39, -13), (31, 37, -7), (36, 29, 3), (33, 19, 12), (28, 8, 18), (25, -7, 23)], 2.3, 1.75, "surface"),
    ("aiv", AIV, "gcv", [T(AIV, (25, -5, 23), (43, -34, -49))], 1.75, 0.5, "surface"),
    ("aiv1", AIV, "aiv", [T(AIV, (30, -22, 13), (46, -18, 7)), T(AIV, (45, -18, 8), (56, -25, -8))], 0.9, 0.4, "surface"),
    ("aiv2", AIV, "aiv", [T(AIV, (36, -41, -11), (22, -51, -30))], 0.8, 0.36, "surface"),
    ("aiv3", AIV, "aiv", [T(AIV, (35, -39, -5), (50, -39, -44))], 0.9, 0.36, "surface"),
    ("aiv4", AIV, "aiv", [T(AIV, (34, -30, 4), (23, -49, -8))], 0.7, 0.36, "surface"),
    ("obl", OBL, "cs", [(17, 41, -14), (13, 46, -5), (11, 49, 5), (13, 47, 16)], 1.0, 0.4, "surface"),
    ("lmv", LMV, "gcv", [T(LMV, (20, 39, -13), (60, -18, -36))], 1.5, 0.42, "surface"),
    ("lmva", LMV, "lmv", [T(LMV, (44, 25, -28), (39, 31, -13))], 0.7, 0.36, "surface"),
    ("pvl", PVL, "cs", [T(PVL, (-3, 29, -29), (54, -14, -45))], 1.5, 0.42, "surface"),
    ("pvla", PVL, "pvl", [T(PVL, (10, 26, -39), (30, 29, -36))], 0.75, 0.36, "surface"),
    ("pvlb", PVL, "pvl", [T(PVL, (22, 17, -45), (31, -2, -50))], 0.75, 0.36, "surface"),
    ("mcv", MCV, "cs", [T(MCV, (-16, 13, -24), (55, -31, -44))], 1.8, 0.5, "surface"),
    ("mcva", MCV, "mcv", [T(MCV, (1, -3, -43), (10, -22, -48)), T(MCV, (9, -21, -48), (18, -29, -50))], 0.8, 0.36, "surface"),
    ("mcvb", MCV, "mcv", [T(MCV, (3, 3, -44), (14, 7, -46))], 0.7, 0.36, "surface"),
    ("scv", SCV, "cs", [(-20.5, 9, -24), (-20.5, 5, -31), T(SCV, (-18.5, -1, -39), (-35, -27, -28)), T(SCV, (-35, -25, -28), (-23, -40, 6))], 1.2, 0.5, "surface"),
    ("rmv", RMV, "scv", [T(RMV, (-37, -27, -26), (39, -34, -49))], 1.0, 0.4, "surface"),
    ("acv1", ACV, "right atrium", [(-31, -32, 6), (-25, -40, 7), T(ACV, (-24, -40, 6), (13, -54, -10))], 1.1, 0.4, "surface"),
    ("acv2", ACV, "right atrium", [(-37.5, -33, -6), (-32, -40, -7), (-22, -47, -11), (-10, -52, -18), (4, -54, -24)], 1.0, 0.4, "surface"),
]
