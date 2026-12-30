package dev.myharness.infrastructure.adapter.directory;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * InMemoryWorkingDirectoryAdapter（working-directory seam 默认实现）测评。
 *
 * <p>覆盖：登记/热更新/查询、绝对路径透传归一化、相对路径按会话当前
 * 目录解析、未登记会话回退进程目录、空白输入安全忽略。</p>
 */
class InMemoryWorkingDirectoryAdapterTest {

    @TempDir
    Path workspace;

    @Test
    void registerAndQueryCurrentCwd() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        port.register("s1", workspace.resolve("proj-a").toString());

        assertEquals(workspace.resolve("proj-a").toString(), port.currentCwd("s1"));
        assertNull(port.currentCwd("s2"));
        assertNull(port.currentCwd(null));
    }

    @Test
    void updateHotSwapsCwdForReusedSession() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        port.register("s1", workspace.resolve("proj-a").toString());
        port.update("s1", workspace.resolve("proj-b").toString());

        assertEquals(workspace.resolve("proj-b").toString(), port.currentCwd("s1"));
    }

    @Test
    void blankRegisterAndUpdateAreIgnored() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        port.register("s1", workspace.resolve("proj-a").toString());
        port.update("s1", "  ");
        port.register(null, workspace.resolve("other").toString());
        port.register("s3", null);

        assertEquals(workspace.resolve("proj-a").toString(), port.currentCwd("s1"));
        assertNull(port.currentCwd("s3"));
    }

    @Test
    void absolutePathPassesThroughNormalized() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        Path project = workspace.resolve("proj-a");
        port.register("s1", project.toString());

        assertEquals(workspace.resolve("other").toString(),
                port.resolve("s1", project.resolve("../other").toString()));
    }

    @Test
    void relativePathResolvesAgainstRegisteredCwd() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        Path project = workspace.resolve("proj-a");
        port.register("s1", project.toString());

        assertEquals(project.resolve("src").resolve("main").toString(),
                port.resolve("s1", "src/main"));
    }

    @Test
    void relativePathAfterUpdateFollowsNewCwd() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        Path updated = workspace.resolve("proj-b");
        port.register("s1", workspace.resolve("proj-a").toString());
        port.update("s1", updated.toString());

        assertEquals(updated.resolve("docs").toString(),
                port.resolve("s1", "docs"));
    }

    @Test
    void unregisteredSessionResolvesAgainstProcessDirectory() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();

        String expected = Paths.get(System.getProperty("user.dir"), "notes.md")
                .normalize().toString();
        assertEquals(expected, port.resolve("unknown", "notes.md"));
        assertEquals(expected, port.resolve(null, "notes.md"));
    }

    @Test
    void blankPathReturnsNull() {
        InMemoryWorkingDirectoryAdapter port = new InMemoryWorkingDirectoryAdapter();
        port.register("s1", workspace.resolve("proj-a").toString());

        assertNull(port.resolve("s1", null));
        assertNull(port.resolve("s1", "   "));
    }
}
