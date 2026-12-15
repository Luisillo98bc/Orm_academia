const projects = {
  "VM-2027-01": { file: "ai-explorers", title: "Clasificador de objetos", summary: "Entrena un modelo para distinguir objetos y comprueba cómo responde con ejemplos nuevos." },
  "VM-2027-02": { file: "python-game-lab", title: "Videojuego de recolección", summary: "Programa un juego 2D con controles, puntos, vidas y reinicio." },
  "VM-2027-03": { file: "web-creators-ai", title: "Sitio web adaptable", summary: "Crea una web con HTML, CSS y JavaScript que funcione en celular y escritorio." },
  "VM-2027-04": { file: "robotech-lab", title: "Casa inteligente con Arduino", summary: "Simula una casa cuyos sensores controlan dos salidas, como una luz y una alarma." },
  "VM-2027-05": { file: "roblox-game-developer", title: "Circuito de aventuras en 3D", summary: "Diseña un recorrido privado con monedas, puntos de control y un marcador." },
};

export function getProgramProject(code?: string) {
  if (!code || !Object.hasOwn(projects, code)) return undefined;
  const project = projects[code as keyof typeof projects];
  return {
    ...project,
    imageUrl: `/course-images/tech-summer-2027-v2/${project.file}.webp`,
    videoUrl: `/course-demos/${project.file}.mp4`,
  };
}
