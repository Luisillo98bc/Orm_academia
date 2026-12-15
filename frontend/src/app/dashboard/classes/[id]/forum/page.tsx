"use client";

import { useParams } from "next/navigation";
import { CourseForum } from "@/components/classroom/course-forum";

export default function ClassForumPage() {
  const { id } = useParams<{ id: string }>();
  return <CourseForum key={id} cohortId={id} />;
}
