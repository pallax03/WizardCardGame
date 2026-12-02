lazy val root = (project in file("."))
  .enablePlugins(JavaAppPackaging, QualityPlugin)
  .settings(
    name := "WizardCardGame",
    scalaVersion := Dependencies.scala3,
    Compile / mainClass := Some("io.github.pallax03.wizard.Main"),
    libraryDependencies ++= Dependencies.libraries
  )

lazy val integration = (project in file("integration"))
  .enablePlugins(ScalafixPlugin)
  .dependsOn(root % "compile->compile;test->test")
  .settings(
    name := "WizardCardGame-integration",
    scalaVersion := Dependencies.scala3,
    semanticdbEnabled := true,
    coverageEnabled := false
  )

lazy val benchmarks = (project in file("benchmarks"))
  .enablePlugins(ScalafixPlugin)
  .dependsOn(root % "compile->compile;compile->test")
  .settings(
    name := "WizardCardGame-benchmarks",
    scalaVersion := Dependencies.scala3,
    semanticdbEnabled := true,
    coverageEnabled := false
  )
