lazy val root = (project in file("."))
  .enablePlugins(JavaAppPackaging, QualityPlugin)
  .settings(
    name := "WizardCardGame",
    scalaVersion := Dependencies.scala3,
    Compile / mainClass := Some("io.github.pallax03.wizard.Main"),
    libraryDependencies ++= Dependencies.libraries
  )

lazy val integration = (project in file("integration"))
  .enablePlugins(QualityPlugin)
  .dependsOn(root % "compile->compile;test->test")
  .settings(
    name := "WizardCardGame-integration",
    scalaVersion := Dependencies.scala3,
    libraryDependencies ++= Dependencies.testcontainers,
    coverageEnabled := false,
    coverageFailOnMinimum := false
  )

lazy val e2e = (project in file("e2e"))
  .enablePlugins(QualityPlugin)
  .dependsOn(root % "compile->compile;test->test")
  .settings(
    name := "WizardCardGame-e2e",
    scalaVersion := Dependencies.scala3,
    libraryDependencies ++= Dependencies.testcontainers,
    coverageEnabled := false,
    coverageFailOnMinimum := false
  )

lazy val benchmarks = (project in file("benchmarks"))
  .enablePlugins(QualityPlugin)
  .dependsOn(root)
  .settings(
    name := "WizardCardGame-benchmarks",
    scalaVersion := Dependencies.scala3,
    coverageEnabled := false,
    coverageFailOnMinimum := false
  )
