package dev.myharness.infrastructure.adapter.sandbox;

import dev.myharness.domain.sandbox.ISandboxPolicyService;
import dev.myharness.domain.sandbox.model.valobj.SandboxExecutionPolicy;
import dev.myharness.domain.sandbox.model.valobj.SandboxPolicyRequest;
import dev.myharness.domain.tool.shell.IShellExecutor;
import dev.myharness.domain.tool.shell.ShellResult;

import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

/**
 * 沙箱感知的 shell 执行器包装。
 * <p>
 * 在 {@link LocalShellExecutor} 外面叠加一层 {@link SandboxPolicyService} 的策略判定：
 * <ul>
 *   <li>{@code READ_ONLY} 模式：直接拒绝一切 shell 执行（shell 必然有副作用）；</li>
     *   <li>{@code WORKSPACE_WRITE} 模式：命令里的 cwd 必须落在会话工作区内，
     *       每个 {@code cd} 目标解析后也必须落在可写根内，且命令文本不得命中
     *       「越界写/提权」黑名单（如 {@code > /etc/...}、{@code sudo}）；</li>
 *   <li>{@code DANGER_FULL_ACCESS}：完全放行。</li>
 * </ul>
 * 与 {@code DangerousCommandGuard}（文本级危险命令黑名单）是互补关系：
 * 本类管「空间边界」，Guard 管「内容危险」。
 *
 */
public class SandboxedShellExecutor implements IShellExecutor {

    /** 在工作区写模式下禁止的命令前缀/模式（命令文本级，作为 cwd 之外的补充防线） */
    private static final List<String> WORKSPACE_ESCAPE_PATTERNS = List.of(
            ">/etc/", ">/boot/", ">/bin/", ">/sbin/",
            "sudo ", "doas ",
            "mount ", "umount ",
            "chroot ", "nsenter "
    );

    /**
     * 提取 cd 命令的目标路径（支持引号包裹），如 {@code cd ~/a && cd "/b c"}。
     * <p>注意：不用文本黑名单拦 {@code cd /} / {@code cd ~}——子串匹配会把
     * {@code cd /Users/xxx/工作区} 这类合法绝对路径一起误杀，改为逐一解析落点校验。</p>
     */
    private static final java.util.regex.Pattern CD_TARGET_PATTERN = java.util.regex.Pattern.compile(
            "(?<![\\w$./-])cd(?:\\s+(\"[^\"]*\"|'[^']*'|[^\\s;&|<>]+))?");

    private final IShellExecutor delegate;
    private final ISandboxPolicyService sandboxPolicyService;
    private final String fallbackWorkspaceRoot;
    private final java.util.function.Supplier<List<Path>> extraRootsSupplier;

    /**
     * 初始化沙箱 Shell 执行器。
     * <p>流程：读取委托执行器和策略服务 → 对每次命令做边界校验。</p>
     */
    public SandboxedShellExecutor(
            IShellExecutor delegate,
            ISandboxPolicyService sandboxPolicyService,
            String fallbackWorkspaceRoot
    ) {
        this(delegate, sandboxPolicyService, fallbackWorkspaceRoot, List::of);
    }

    /**
     * 带动态额外根的构造：每次执行时从 supplier 取当前会话授权的工程目录。
     */
    public SandboxedShellExecutor(
            IShellExecutor delegate,
            ISandboxPolicyService sandboxPolicyService,
            String fallbackWorkspaceRoot,
            java.util.function.Supplier<List<Path>> extraRootsSupplier
    ) {
        this.delegate = delegate;
        this.sandboxPolicyService = sandboxPolicyService;
        this.fallbackWorkspaceRoot = fallbackWorkspaceRoot;
        this.extraRootsSupplier = extraRootsSupplier != null ? extraRootsSupplier : List::of;
    }

    @Override
    public ShellResult execute(String command, String cwd, long timeoutMs) {
        SandboxExecutionPolicy policy = sandboxPolicyService.resolveWithExtraRoots(
                new SandboxPolicyRequest(
                        Optional.ofNullable(cwd != null ? Path.of(cwd) : null),
                        Optional.empty()
                ),
                extraRootsSupplier.get()
        );

        return switch (policy.mode()) {
            case READ_ONLY -> new ShellResult(
                    "",
                    "[sandbox] shell_execute denied: current sandbox mode is read-only; " +
                            "shell commands may produce side effects and are not allowed",
                    -100, 0);
            case WORKSPACE_WRITE -> executeInWorkspace(command, cwd, timeoutMs, policy);
            case DANGER_FULL_ACCESS -> delegate.execute(command, cwd, timeoutMs);
        };
    }

    /**
     * 在工作区写模式内执行 Shell 命令。
     * <p>流程：规范化 cwd → 校验是否落在任一可写根（工作区或授权工程目录）和逃逸命令 → 委托本地执行器。</p>
     */
    private ShellResult executeInWorkspace(String command, String cwd, long timeoutMs,
                                           SandboxExecutionPolicy policy) {
        // 1. cwd 边界：必须落在任一可写根内
        List<Path> roots = policy.workspaceRoots() != null && !policy.workspaceRoots().isEmpty()
                ? policy.workspaceRoots()
                : policy.workspaceRoot().map(List::of).orElse(List.of(Path.of(fallbackWorkspaceRoot)));
        Path target = cwd != null && !cwd.isBlank()
                ? Path.of(cwd).toAbsolutePath().normalize()
                : roots.get(0);
        boolean withinAnyRoot = roots.stream().anyMatch(target::startsWith);
        if (!withinAnyRoot) {
            return new ShellResult(
                    "",
                    "[sandbox] shell_execute denied: cwd " + target +
                            " is outside all writable roots " + roots,
                    -101, 0);
        }

        // 2. 命令文本级越界黑名单（防 sudo 提权等）
        String lower = command.toLowerCase(java.util.Locale.ROOT);
        for (String pattern : WORKSPACE_ESCAPE_PATTERNS) {
            if (lower.contains(pattern.toLowerCase())) {
                return new ShellResult(
                        "",
                        "[sandbox] shell_execute denied under workspace-write: " +
                                "command contains forbidden pattern '" + pattern + "'",
                        -102, 0);
            }
        }

        // 3. cd 目标校验：cd 会改变命令的有效目录，逐一解析落点并要求落在可写根内
        String cdDenied = validateCdTargets(command, target, roots);
        if (cdDenied != null) {
            return new ShellResult(
                    "",
                    "[sandbox] shell_execute denied under workspace-write: " + cdDenied,
                    -102, 0);
        }

        return delegate.execute(command, target.toString(), timeoutMs);
    }

    /**
     * 校验命令中所有 cd 目标是否落在任一可写根内。
     * <p>流程：正则提取目标 → 展开 ~/$HOME → 相对 cwd 解析并规范化 → 边界判定。
     * 无法静态解析的目标（变量替换、命令替换、cd -、裸 cd）一律拒绝，保证不漏判。</p>
     *
     * @return null 表示全部合法；否则返回拒绝原因
     */
    private String validateCdTargets(String command, Path cwd, List<Path> roots) {
        java.util.regex.Matcher matcher = CD_TARGET_PATTERN.matcher(command);
        while (matcher.find()) {
            String raw = matcher.group(1);
            if (raw == null) {
                return "bare 'cd' escapes to home directory which is outside all writable roots";
            }
            String t = raw;
            if (t.length() >= 2 && (t.charAt(0) == '"' || t.charAt(0) == '\'')) {
                t = t.substring(1, t.length() - 1).trim();
            }
            if (t.isEmpty()) {
                return "bare 'cd' escapes to home directory which is outside all writable roots";
            }
            String home = System.getProperty("user.home");
            if (t.equals("~")) {
                t = home;
            } else if (t.startsWith("~/")) {
                t = home + t.substring(1);
            }
            t = t.replace("${HOME}", home).replace("$HOME", home);
            if (t.contains("~") || t.contains("$") || t.contains("`")) {
                return "cd target '" + raw + "' contains unresolvable variable/substitution";
            }
            if (t.equals("-")) {
                return "cd '-' cannot be statically resolved under workspace-write";
            }
            Path resolved = Path.of(t.startsWith("/") ? t : cwd.resolve(t).toString())
                    .toAbsolutePath().normalize();
            boolean withinAnyRoot = roots.stream().anyMatch(resolved::startsWith);
            if (!withinAnyRoot) {
                return "cd target " + resolved + " is outside all writable roots " + roots;
            }
        }
        return null;
    }
}
