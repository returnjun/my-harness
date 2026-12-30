package dev.myharness.api;

import dev.myharness.api.response.Response;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

class ApiArchitectureTest {

    @Test
    void apiMustNotDependOnDomainOrInfrastructure() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness");

        ArchRuleDefinition.noClasses()
                .that().resideInAPackage("dev.myharness.api..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "dev.myharness.domain..",
                        "dev.myharness.infrastructure.."
                )
                .check(classes);
    }

    @Test
    void apiContractsMustUseDtoNaming() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness.api");

        ArchRuleDefinition.classes()
                .that().resideInAPackage("dev.myharness.api.dto")
                .should().haveSimpleNameEndingWith("DTO")
                .check(classes);
    }

    @Test
    void apiResponseMustOnlyContainWrappers() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness.api");

        ArchRuleDefinition.classes()
                .that().resideInAPackage("dev.myharness.api.response")
                .should().haveSimpleName("Response")
                .orShould().haveSimpleName("ResponsePage")
                .check(classes);
    }

    @Test
    void apiInterfaceMethodsMustReturnResponseWrapper() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness.api");

        ArchRuleDefinition.methods()
                .that().areDeclaredInClassesThat().resideInAPackage("dev.myharness.api")
                .should().haveRawReturnType(Response.class)
                .check(classes);
    }

    @Test
    void streamContractsMustReturnSseEmitter() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness.api.stream");

        ArchRuleDefinition.methods()
                .that().areDeclaredInClassesThat()
                .resideInAPackage("dev.myharness.api.stream")
                .should().haveRawReturnType(SseEmitter.class)
                .check(classes);
    }
}
