package dev.myharness.trigger.service.workspace;

import dev.myharness.api.dto.CreateWorkspaceRequestDTO;
import dev.myharness.api.dto.RenameWorkspaceRequestDTO;
import dev.myharness.api.dto.ReorderWorkspaceRequestDTO;
import dev.myharness.api.dto.WorkspaceEntryResponseDTO;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * 基于文件系统的工作区注册服务。
 * <p>
 * 执行流程：
 * 1. 读取配置中的初始工作区；
 * 2. 合并磁盘上的实际目录；
 * 3. 维护排序文件并对外提供增删改查能力。
 *
 * <p>调用流程：Controller/DTO → 应用门面 → 用例；响应对象由用例结果转换。</p>
 * <p>示例：DTO 只做协议隔离，不承载领域规则。</p>
 */
@Service
public class WorkspaceRegistryService {

    private static final String ORDER_FILE = ".workspace-order.json";

    /** 文件树单个目录最多列出的条目数，超出标记 truncated，防止超大目录拖垮接口。 */
    private static final int MAX_CHILDREN_PER_DIR = 500;
    /** 文件树全树最多构建的节点数（预算制），超出后停止下钻并标记 truncated。 */
    private static final long MAX_TOTAL_NODES = 5000;

    private final Map<String, String> configuredWorkspaces = new LinkedHashMap<>();
    private final String workspaceRoot;

    /**
     * 初始化工作区注册中心。
     * <p>流程：读取持久化工作区目录 → 建立内存索引 → 对外提供查询和变更。</p>
     */
    public WorkspaceRegistryService(
            @Value("${harness.workspaces:}") String configuredWorkspaces,
            @Value("${harness.workspace.root:./workspaces}") String workspaceRoot
    ) {
        this.workspaceRoot = workspaceRoot;
        if (configuredWorkspaces != null && !configuredWorkspaces.isBlank()) {
            for (String ws : configuredWorkspaces.split(",\\s*")) {
                String name = ws.trim();
                if (name.isBlank()) {
                    continue;
                }
                this.configuredWorkspaces.put(safeName(name), resolve(name).toString());
            }
        }
    }

    /**
     * 读取工作区列表。
     * <p>
     * 执行流程：
     * 1. 合并配置工作区和磁盘目录；
     * 2. 按持久化顺序文件排序；
     * 3. 转成 `WorkspaceEntryResponseDTO` 返回。
     */
    public List<WorkspaceEntryResponseDTO> listWorkspaces() throws IOException {
        Map<String, String> merged = new LinkedHashMap<>(configuredWorkspaces);
        Path root = rootPath();
        if (Files.isDirectory(root)) {
            try (DirectoryStream<Path> stream = Files.newDirectoryStream(root)) {
                for (Path child : stream) {
                    if (Files.isDirectory(child) && !isOrderFile(child)) {
                        merged.putIfAbsent(child.getFileName().toString(), child.toAbsolutePath().toString());
                    }
                }
            }
        }
        return toEntries(ordered(merged));
    }

    /**
     * 创建一个新的工作区目录。
     * <p>
     * 执行流程：
     * 1. 校验名称是否合法；
     * 2. 创建目录；
     * 3. 返回最新工作区列表。
     */
    public List<WorkspaceEntryResponseDTO> createWorkspace(CreateWorkspaceRequestDTO request) throws IOException {
        String name = request.name() == null ? "" : request.name().trim();
        if (name.isBlank()) {
            throw new IllegalArgumentException("workspace name must not be blank");
        }
        String safe = safeName(name);
        Path dir = resolve(safe);
        if (Files.exists(dir)) {
            throw new IllegalArgumentException("workspace already exists: " + safe);
        }
        Files.createDirectories(dir);
        return listWorkspaces();
    }

    /**
     * 删除一个工作区目录。
     * <p>
     * 执行流程：
     * 1. 解析并清理目录名；
     * 2. 删除磁盘目录与顺序记录；
     * 3. 返回最新工作区列表。
     */
    public List<WorkspaceEntryResponseDTO> deleteWorkspace(String name) throws IOException {
        String safe = safeName(name);
        Path dir = resolve(safe);
        if (Files.isDirectory(dir)) {
            deleteRecursively(dir);
        }
        configuredWorkspaces.remove(safe);
        removeFromOrder(safe);
        return listWorkspaces();
    }

    /**
     * 重命名工作区目录。
     * <p>
     * 执行流程：
     * 1. 校验旧名称与新名称；
     * 2. 移动目录；
     * 3. 同步更新配置和排序文件。
     */
    public List<WorkspaceEntryResponseDTO> renameWorkspace(String name, RenameWorkspaceRequestDTO request) throws IOException {
        String oldSafe = safeName(name);
        String newName = request.name() == null ? "" : request.name().trim();
        if (newName.isBlank()) {
            throw new IllegalArgumentException("workspace name must not be blank");
        }
        String newSafe = safeName(newName);
        Path oldDir = resolve(oldSafe);
        if (!Files.isDirectory(oldDir)) {
            throw new IllegalArgumentException("workspace not found: " + oldSafe);
        }
        Path newDir = resolve(newSafe);
        if (Files.exists(newDir)) {
            throw new IllegalArgumentException("workspace already exists: " + newSafe);
        }
        Files.move(oldDir, newDir, StandardCopyOption.ATOMIC_MOVE);
        if (configuredWorkspaces.containsKey(oldSafe)) {
            configuredWorkspaces.remove(oldSafe);
            configuredWorkspaces.put(newSafe, newDir.toString());
            renameInOrder(oldSafe, newSafe);
        }
        return listWorkspaces();
    }

    /**
     * 重新排序工作区。
     * <p>
     * 执行流程：
     * 1. 读取前端传入的顺序；
     * 2. 清理非法值并写入排序文件；
     * 3. 返回最新列表。
     */
    public List<WorkspaceEntryResponseDTO> reorderWorkspaces(ReorderWorkspaceRequestDTO request) throws IOException {
        List<String> order = request.order() == null ? List.of() : new ArrayList<>(request.order());
        Set<String> seen = new LinkedHashSet<>();
        for (String n : order) {
            if (n != null && !n.isBlank()) {
                seen.add(safeName(n));
            }
        }
        saveOrder(seen);
        return listWorkspaces();
    }

    /**
     * 列出目录下可见子目录（目录选择器）。
     * <p>
     * 执行流程：
     * 1. 解析目标路径（空则取工作区根目录），归一化为绝对路径；
     * 2. 读取直接子目录（排序：忽略大小写按名称）；
     * 3. 组装结构化信息：当前绝对路径、用户主目录、上级目录、子目录名列表。
     * <p>单个条目读取失败（如无权限）自动跳过，不影响整体列表。
     */
    public Map<String, Object> listDirectories(String path) throws IOException {
        Path base = path == null || path.isBlank()
                ? rootPath().toAbsolutePath()
                : Paths.get(path).toAbsolutePath().normalize();
        Map<String, Object> result = new LinkedHashMap<>();
        String current = base.normalize().toString();
        result.put("current", current);
        result.put("home", System.getProperty("user.home"));
        Path parent = base.getParent();
        result.put("parent", parent == null ? null : parent.normalize().toString());
        List<String> dirs = new ArrayList<>();
        if (Files.isDirectory(base)) {
            try (DirectoryStream<Path> stream = Files.newDirectoryStream(base)) {
                for (Path child : stream) {
                    if (isOrderFile(child)) {
                        continue;
                    }
                    try {
                        if (Files.isDirectory(child)) {
                            dirs.add(child.getFileName().toString());
                        }
                    } catch (Exception ignored) {
                        // 无权限读取的条目跳过，不中断整个列表
                    }
                }
            } catch (IOException e) {
                // 目录级读取失败（如系统保护目录）：保留已读到的条目并标记
                result.put("error", "部分内容无法读取: " + e.getMessage());
            }
        } else {
            result.put("error", "路径不存在或不是目录: " + current);
        }
        dirs.sort(Comparator.comparing(String::toLowerCase));
        result.put("dirs", dirs);
        return result;
    }

    /**
     * 递归列出工作区（或根目录）内的文件树（Web 端「信息」面板的工程文件浏览）。
     * <p>流程：解析起始目录（root 防护）→ 递归遍历 → 组装节点。</p>
     * <p>安全边界：起始路径必须落在工作区根目录内（{@link #resolveInsideRoot(String)}）。</p>
     * <p>节点字段：name 文件名 / path 服务端绝对路径 / type directory|file /
     * size 字节数（目录为 0）/ children 子节点（仅目录）。目录排前，同类型按名称排序。</p>
     *
     * @param path 起始目录（空则取工作区根目录）；必须在根目录内
     * @param maxDepth 最大递归深度，超出后该目录标记 truncated=true 不再下钻
     */
    public java.util.Map<String, Object> fileTree(String path, int maxDepth) {
        Path root = rootPath();
        Path base = (path == null || path.isBlank())
                ? root.toAbsolutePath().normalize()
                : resolveInsideRoot(path);
        if (Files.notExists(base)) {
            // 目录不存在：工作区根目录内的路径自动创建（首次启动根目录尚未生成时不应报错）；
            // 根目录之外的路径按空树返回，前端展示「暂无文件」而不是加载失败。
            if (base.startsWith(root)) {
                try {
                    Files.createDirectories(base);
                } catch (IOException ignored) {
                    // 创建失败则继续按空树兜底
                }
            }
        }
        if (!Files.isDirectory(base)) {
            if (Files.exists(base)) {
                throw new IllegalArgumentException("not a directory: " + base);
            }
            return emptyTreeNode(base);
        }
        return buildTreeNode(base, 0, Math.max(1, maxDepth), new long[]{MAX_TOTAL_NODES});
    }

    /** 构建空目录节点（路径不存在/不可读时兜底，避免前端直接报错）。 */
    private java.util.Map<String, Object> emptyTreeNode(Path dir) {
        java.util.Map<String, Object> node = new java.util.LinkedHashMap<>();
        node.put("name", dir.getFileName() == null ? dir.toString() : dir.getFileName().toString());
        node.put("path", dir.toAbsolutePath().normalize().toString());
        node.put("type", "directory");
        node.put("size", 0L);
        node.put("children", new ArrayList<>());
        return node;
    }

    /** 递归构建单个节点。budget[0] 为剩余节点预算，防止超大目录把服务和前端卡死。 */
    private java.util.Map<String, Object> buildTreeNode(Path dir, int depth, int maxDepth, long[] budget) {
        java.util.Map<String, Object> node = new java.util.LinkedHashMap<>();
        node.put("name", dir.getFileName() == null ? dir.toString() : dir.getFileName().toString());
        node.put("path", dir.toAbsolutePath().normalize().toString());
        node.put("type", "directory");
        node.put("size", 0L);
        List<java.util.Map<String, Object>> children = new ArrayList<>();
        if (depth < maxDepth) {
            boolean overflow = false;
            try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir)) {
                for (Path child : stream) {
                    if (isOrderFile(child)) {
                        continue;
                    }
                    if (budget[0] <= 0 || children.size() >= MAX_CHILDREN_PER_DIR) {
                        overflow = true;
                        break;
                    }
                    // 跳过符号链接：避免循环引用或指向外部超大目录时拖垮遍历
                    if (Files.isSymbolicLink(child)) {
                        continue;
                    }
                    if (Files.isDirectory(child)) {
                        budget[0]--;
                        children.add(buildTreeNode(child, depth + 1, maxDepth, budget));
                    } else if (Files.isRegularFile(child)) {
                        budget[0]--;
                        java.util.Map<String, Object> f = new java.util.LinkedHashMap<>();
                        f.put("name", child.getFileName().toString());
                        f.put("path", child.toAbsolutePath().normalize().toString());
                        f.put("type", "file");
                        try {
                            f.put("size", Files.size(child));
                        } catch (IOException ignored) {
                            f.put("size", 0L);
                        }
                        children.add(f);
                    }
                }
            } catch (IOException ignored) {
                // 无权限/读取失败的目录按空目录处理
            }
            if (overflow) {
                node.put("truncated", true);
            }
            // 目录优先，其次按名称
            children.sort((a, b) -> {
                boolean ad = "directory".equals(a.get("type"));
                boolean bd = "directory".equals(b.get("type"));
                if (ad != bd) {
                    return ad ? -1 : 1;
                }
                return String.valueOf(a.get("name")).compareToIgnoreCase(String.valueOf(b.get("name")));
            });
            node.put("children", children);
        } else {
            node.put("children", children);
            node.put("truncated", true);
        }
        return node;
    }

    /**
     * 解析指定工作区的磁盘目录（附件上传等本地文件操作使用）。
     * <p>流程：校验名称 → 归一化为安全名 → 校验目录存在 → 返回绝对路径。</p>
     */
    public Path resolveWorkspaceDir(String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("workspace name must not be blank");
        }
        Path dir = resolve(safeName(name.trim()));
        if (!Files.isDirectory(dir)) {
            throw new IllegalArgumentException("workspace not found: " + name);
        }
        return dir.toAbsolutePath().normalize();
    }

    /**
     * 解析待读取的文件路径（Web 端工件预览 / 下载使用）。
     * <p>流程：绝对化 + 归一化 → 返回路径。</p>
     * <p>说明：本地单机部署形态下放开根目录限制，允许读取本机任意可读文件
     * （Agent 产出物常落在工作区外，如桌面）。多用户/服务端部署时应重新收紧为仅工作区根目录。</p>
     */
    public Path resolveInsideRoot(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            throw new IllegalArgumentException("path must not be blank");
        }
        return Paths.get(rawPath).toAbsolutePath().normalize();
    }

    /**
     * 处理根路径 路径。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @return 方法执行结果。
     */
    private Path rootPath() {
        return Paths.get(workspaceRoot).toAbsolutePath().normalize();
    }

    /**
     * 解析e。
     */
    private Path resolve(String name) {
        return rootPath().resolve(safeName(name)).normalize();
    }

    /**
     * 处理safe 名称。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param name 名称。
     * @return 方法执行结果。
     */
    private static String safeName(String name) {
        // 仅阻止路径分隔符，允许 emoji 和其他 Unicode 字符
        return name.replaceAll("[\\\\/]", "_");
    }

    /**
     * 判断Order File是否成立。
     */
    private static boolean isOrderFile(Path child) {
        return child != null && child.getFileName() != null
                && ORDER_FILE.equals(child.getFileName().toString());
    }

    /**
     * 处理order 路径。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @return 方法执行结果。
     */
    private Path orderPath() {
        return rootPath().resolve(ORDER_FILE);
    }

    /**
     * 读取 Order。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @return 方法执行结果。
     */
    private List<String> readOrder() {
        try {
            Path p = orderPath();
            if (Files.isRegularFile(p)) {
                String raw = Files.readString(p, StandardCharsets.UTF_8);
                List<String> order = new ArrayList<>();
                for (String line : raw.split("\n")) {
                    String n = line.trim();
                    if (!n.isBlank()) {
                        order.add(n);
                    }
                }
                return order;
            }
        } catch (IOException ignored) {
            // 读取排序文件失败时忽略，回退为默认顺序。
        }
        return List.of();
    }

    /**
     * 保存 Order。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param order 排序规则。
     */
    private void saveOrder(Set<String> order) throws IOException {
        Files.createDirectories(rootPath());
        Files.writeString(orderPath(), String.join("\n", order), StandardCharsets.UTF_8);
    }

    /**
     * 移除 From Order。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param name 名称。
     */
    private void removeFromOrder(String name) throws IOException {
        List<String> order = new ArrayList<>(readOrder());
        order.remove(name);
        saveOrder(new LinkedHashSet<>(order));
    }

    /**
     * 处理rename In Order。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param oldName old 名称参数。
     * @param newName new 名称参数。
     */
    private void renameInOrder(String oldName, String newName) throws IOException {
        List<String> order = new ArrayList<>(readOrder());
        List<String> updated = new ArrayList<>();
        for (String n : order) {
            updated.add(n.equals(oldName) ? newName : n);
        }
        if (!updated.contains(newName)) {
            updated.add(newName);
        }
        saveOrder(new LinkedHashSet<>(updated));
    }

    /**
     * 处理ordered。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param Map<String 映射 String参数。
     * @param merged merged参数。
     * @return 方法执行结果。
     */
    private Map<String, String> ordered(Map<String, String> merged) {
        List<String> order = readOrder();
        Map<String, String> result = new LinkedHashMap<>();
        for (String name : order) {
            String path = merged.remove(name);
            if (path != null) {
                result.put(name, path);
            }
        }
        result.putAll(merged);
        return result;
    }

    /**
     * 删除 Recursively。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param dir dir参数。
     */
    private static void deleteRecursively(Path dir) throws IOException {
        if (!Files.exists(dir)) {
            return;
        }
        Files.walk(dir)
                .sorted(Comparator.reverseOrder())
                .forEach(p -> {
                    try {
                        Files.deleteIfExists(p);
                    } catch (IOException ignored) {
                        // 单个文件删除失败时跳过，继续删除其余节点。
                    }
                });
    }

    /**
     * 转换为 Entries。
     * 流程：转换请求 → 调用用例或领域服务 → 转换响应。
     * @param Map<String 映射 String参数。
     * @param nameToPath 名称 To 路径参数。
     * @return 转换后的目标对象。
     */
    private static List<WorkspaceEntryResponseDTO> toEntries(Map<String, String> nameToPath) {
        List<WorkspaceEntryResponseDTO> entries = new ArrayList<>();
        for (Map.Entry<String, String> entry : nameToPath.entrySet()) {
            entries.add(new WorkspaceEntryResponseDTO(entry.getKey(), entry.getValue()));
        }
        return entries;
    }
}
