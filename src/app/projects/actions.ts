"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { auth } from "@/../auth";
import { db } from "@/lib/db";
import { canManageProjects, getPermissionContext } from "@/lib/permissions";
import { parseProjectInput, slugifyProjectName } from "@/lib/projects";

async function mayManage() {
  const session = await auth();
  return !!session?.user?.id && canManageProjects(await getPermissionContext(session.user.id));
}

/** Creates a project, or updates one when `id` is set. The slug never changes, so links keep working. */
export async function saveProject(form: FormData): Promise<{ error?: string; slug?: string }> {
  if (!(await mayManage())) return { error: "You do not have permission to manage projects." };
  const id = form.get("id");
  if (id !== null && (typeof id !== "string" || id.length > 100)) return { error: "Invalid project." };
  const parsed = parseProjectInput({ name: form.get("name"), description: form.get("description") ?? "", color: form.get("color"), icon: form.get("icon") });
  if ("error" in parsed) return parsed;

  let slug: string | undefined;
  try {
    if (id) {
      slug = (await db.project.update({ where: { id }, data: parsed.data, select: { slug: true } })).slug;
    } else {
      const base = slugifyProjectName(parsed.data.name);
      for (let attempt = 1; attempt <= 50 && !slug; attempt++) {
        try {
          slug = (await db.project.create({ data: { ...parsed.data, slug: attempt === 1 ? base : `${base}-${attempt}` }, select: { slug: true } })).slug;
        } catch (error) {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
        }
      }
      if (!slug) return { error: "Too many projects share this name. Choose a different one." };
    }
  } catch (error) {
    console.error("Saving project failed", error);
    return { error: "Could not save this project. Refresh and try again." };
  }
  revalidatePath("/", "layout");
  return { slug };
}

export async function setProjectArchived(id: string, archived: boolean): Promise<{ error?: string }> {
  if (!(await mayManage())) return { error: "You do not have permission to manage projects." };
  if (typeof id !== "string" || !id || typeof archived !== "boolean") return { error: "Invalid project." };
  try {
    await db.project.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
  } catch {
    return { error: "Could not update this project. Refresh and try again." };
  }
  revalidatePath("/", "layout");
  return {};
}
