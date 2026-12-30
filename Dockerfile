FROM eclipse-temurin:17-jre-alpine AS base
WORKDIR /app

FROM maven:3.9-eclipse-temurin-17-alpine AS build
WORKDIR /src
COPY pom.xml .
COPY my-harness-api/pom.xml my-harness-api/
COPY my-harness-app/pom.xml my-harness-app/
COPY my-harness-case/pom.xml my-harness-case/
COPY my-harness-domain/pom.xml my-harness-domain/
COPY my-harness-infrastructure/pom.xml my-harness-infrastructure/
COPY my-harness-trigger/pom.xml my-harness-trigger/
COPY my-harness-types/pom.xml my-harness-types/
COPY plugins/sample-tools-plugin/pom.xml plugins/sample-tools-plugin/
COPY plugins/my-harness-plugin-archetype/pom.xml plugins/my-harness-plugin-archetype/
RUN mvn dependency:go-offline -q
COPY . .
RUN mvn package -DskipTests -q

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /src/my-harness-app/target/*.jar app.jar
EXPOSE 8090
ENTRYPOINT ["java", "-jar", "app.jar", "--spring.profiles.active=standalone"]
