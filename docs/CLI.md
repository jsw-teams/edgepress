# EdgePress CLI

The EdgePress CLI exposes one command. Edit the source files directly, then generate the static output from the site project directory:

```sh
edgepress g
```

Use `--force` to regenerate every page instead of reusing incremental output:

```sh
edgepress g --force
```

There are no EdgePress commands for project setup, content creation, themes, components, serving, cleaning, or deployment. Read the relevant guide and edit those files directly. Preview and publishing belong to the editor or static host used by the project.
