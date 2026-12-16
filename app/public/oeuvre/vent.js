// O3 · Un seul vent pour toute la scène (D-066), pour que tout ce qui bouge raconte le même temps qu'il fait :
// la houle du shader de la mer avance déjà vers (−0,83 ; −0,56) (sin(0,22x + 0,15z + t) : la crête recule
// le long de (0,22 ; 0,15)), et les rafales qui couchent l'herbe aussi. On en tire une direction commune :
// l'herbe et les fleurs se couchent, la fumée des cheminées dérive, les nuages avancent dans ce sens, et le
// moulin tourne ses ailes face au vent (vers d'où il vient).

const vx = -0.22;
const vz = -0.15;
const n = Math.hypot(vx, vz);

/** Direction (unitaire, dans le plan xz) vers laquelle souffle le vent. */
export const VENT = Object.freeze({ x: vx / n, z: vz / n });

/** Angle de rotation (autour de y) qui tourne l'avant d'un objet (+z local) face au vent, vers d'où il vient. */
export const CAP_FACE_AU_VENT = Math.atan2(-VENT.x, -VENT.z);
