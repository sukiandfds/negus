// Both the browser and MCP use directory identities. Clients only supply an ID.
export function projectFiles(row) {
  if (!row?.root) throw Object.assign(Error('项目目录不存在'), { statusCode: 404 });
  return { projectRoot: row.root, project: row.name };
}

export async function requestProject({ directory, project, projectRoot }, url) {
  const id = url.searchParams.get('projectId');
  if (!id) return { projectRoot, project };
  const listing = await directory?.list();
  return projectFiles(listing?.projects.find(row => row.projectId === id));
}
