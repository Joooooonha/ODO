# 앱 서버 이미지 (14_Infra_spec.md "구현 방법")
# 1단계: jar 빌드. 테스트는 CI에서 따로 돌리므로 여기서는 건너뛴다.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /workspace
# 의존성 층을 먼저 만들어, 소스만 바뀌면 의존성을 다시 받지 않게 한다.
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN ./gradlew --no-daemon dependencies > /dev/null
COPY src src
RUN ./gradlew --no-daemon bootJar -x test \
 && java -Djarmode=tools -jar build/libs/*-SNAPSHOT.jar extract --layers --launcher --destination extracted

# 2단계: 실행. 잘 바뀌지 않는 층부터 쌓아, 새 버전을 받을 때 바뀐 층(application)만 받게 한다.
FROM eclipse-temurin:21-jre
# 숫자 UID로 둔다. K8s의 runAsNonRoot는 이름(odo)만으로는 root가 아닌지 확인하지 못해 파드를 띄우지 않는다.
RUN groupadd --system --gid 10001 odo && useradd --system --uid 10001 --gid odo --no-create-home odo
WORKDIR /app
COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./
USER 10001:10001
EXPOSE 8080 8081
# 힙은 컨테이너 메모리 한도의 75%. 나머지는 스레드 스택, 메타스페이스, 직접 버퍼 몫이다.
# 운영(K8s)에서는 deploy/k8s/app/api.yaml의 JAVA_TOOL_OPTIONS가 이 값을 덮는다(노드 메모리에 맞춰 60%).
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
