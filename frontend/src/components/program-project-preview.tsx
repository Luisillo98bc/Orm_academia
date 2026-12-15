import { getProgramProject } from "@/lib/program-projects";

export function ProgramProjectPreview({ code }: { code?: string }) {
  const project = getProgramProject(code);
  if (!project) return null;

  return (
    <section className="space-y-4" id="proyecto-del-programa" aria-labelledby="program-project-title">
      <div className="space-y-2">
        <h2 id="program-project-title" className="text-2xl font-semibold">Así puede quedar tu proyecto</h2>
        <p className="font-semibold">{project.title}</p>
        <p className="text-sm leading-6 text-muted-foreground">{project.summary}</p>
      </div>
      <video aria-label={`Demostración de ${project.title}`} controls playsInline preload="none" poster={`/course-demos/${project.file}.webp`} className="mx-auto aspect-[9/16] w-full max-w-[17rem] rounded-xl border border-border bg-brand-ink" src={project.videoUrl} />
    </section>
  );
}
