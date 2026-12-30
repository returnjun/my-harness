package dev.myharness.cases;

import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition;
import org.junit.jupiter.api.Test;

class CaseArchitectureTest {

    @Test
    void casesMustNotDependOnInfrastructure() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness");

        ArchRuleDefinition.noClasses()
                .that().resideInAPackage("dev.myharness.cases..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        "dev.myharness.infrastructure.."
                )
                .check(classes);
    }

    @Test
    void casesMustNotDeclareBusinessObjects() {
        var classes = new ClassFileImporter()
                .withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("dev.myharness.cases");

        ArchRuleDefinition.noClasses()
                .that().resideInAPackage("dev.myharness.cases..")
                .and().doNotHaveFullyQualifiedName(
                        "dev.myharness.cases.plugin.lifecycle.PluginRuntimeCommand")
                .should().haveSimpleNameEndingWith("Command")
                .orShould().haveSimpleNameEndingWith("Result")
                .orShould().haveSimpleNameEndingWith("View")
                .orShould().haveSimpleNameEndingWith("Query")
                .check(classes);
    }
}
