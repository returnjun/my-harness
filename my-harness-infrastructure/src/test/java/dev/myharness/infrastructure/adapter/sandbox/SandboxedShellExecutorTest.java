package dev.myharness.infrastructure.adapter.sandbox;

import dev.myharness.domain.sandbox.ISandboxPolicyService;
import dev.myharness.domain.sandbox.model.valobj.SandboxExecutionPolicy;
import dev.myharness.domain.sandbox.model.valobj.SandboxPolicyRequest;
import dev.myharness.domain.tool.shell.IShellExecutor;
import dev.myharness.domain.tool.shell.ShellResult;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@link SandboxedShellExecutor} cd 目标校验回归测试：
 * 旧实现用 "cd /" / "cd ~" 子串黑名单，会把 cd 到工作区内绝对路径/家目录下子路径合法命令误杀（exit -102）。
 */
class SandboxedShellExecutorTest {

    @TempDir
    Path workspace;

    private SandboxedShellExecutor newExecutor(IShellExecutor delegate) {
        ISandboxPolicyService policyService = new ISandboxPolicyService() {
            @Override
            public SandboxExecutionPolicy resolve(SandboxPolicyRequest request) {
                return SandboxExecutionPolicy.workspaceWrite(workspace);
            }
        };
        return new SandboxedShellExecutor(delegate, policyService, workspace.toString());
    }

    @Test
    void cdToAbsolutePathInsideWorkspaceIsAllowed() {
        AtomicReference<String> executed = new AtomicReference<>();
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) -> {
            executed.set(command);
            return new ShellResult("ok", "", 0, 0);
        });
        // 旧实现会命中 "cd /" 子串被误杀；现在应放行（目标在可写根内）
        ShellResult result = executor.execute(
                "cd " + workspace.resolve("sub") + " && ls -la", workspace.toString(), 1000);
        assertEquals(0, result.exitCode(), "stderr=" + result.stderr());
        assertNotNull(executed.get());
    }

    @Test
    void cdToHomeSubdirInsideWorkspaceIsAllowed() {
        // cwd 即工作区根，cd 到根内相对/家目录形式子路径都应放行
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) ->
                new ShellResult("ok", "", 0, 0));
        ShellResult result = executor.execute(
                "cd " + workspace + " && ls", workspace.resolve("sub").toString(), 1000);
        assertEquals(0, result.exitCode(), "stderr=" + result.stderr());
    }

    @Test
    void cdToRootIsDenied() {
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) -> {
            throw new AssertionError("delegate must not be called");
        });
        ShellResult result = executor.execute("cd / && ls", workspace.toString(), 1000);
        assertEquals(-102, result.exitCode());
    }

    @Test
    void cdToHomeOutsideWorkspaceIsDenied() {
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) -> {
            throw new AssertionError("delegate must not be called");
        });
        ShellResult result = executor.execute("cd ~ && ls -la", workspace.toString(), 1000);
        assertEquals(-102, result.exitCode());
    }

    @Test
    void bareCdIsDenied() {
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) ->
                new ShellResult("ok", "", 0, 0));
        ShellResult result = executor.execute("cd", workspace.toString(), 1000);
        assertEquals(-102, result.exitCode());
    }

    @Test
    void cdWithCommandSubstitutionIsDenied() {
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) ->
                new ShellResult("ok", "", 0, 0));
        ShellResult result = executor.execute("cd $(pwd) && ls", workspace.toString(), 1000);
        assertEquals(-102, result.exitCode());
    }

    @Test
    void sudoStillDeniedByTextPattern() {
        SandboxedShellExecutor executor = newExecutor((command, cwd, timeoutMs) ->
                new ShellResult("ok", "", 0, 0));
        ShellResult result = executor.execute("sudo ls", workspace.toString(), 1000);
        assertEquals(-102, result.exitCode());
        assertTrue(result.stderr().contains("sudo"));
    }
}
