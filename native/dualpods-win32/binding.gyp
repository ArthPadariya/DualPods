{
  "targets": [
    {
      "target_name": "dualpods_win32",
      "sources": [
        "src/addon.cc"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")"
      ],
      "dependencies": [
        "<!(node -p \"require('node-addon-api').gyp\")"
      ],
      "defines": [
        "NAPI_DISABLE_CPP_EXCEPTIONS",
        "UNICODE",
        "_UNICODE"
      ],
      "msvs_settings": {
        "VCCLCompilerTool": {
          "ExceptionHandling": 0
        },
        "VCLinkerTool": {
          "AdditionalDependencies": [
            "ole32.lib",
            "avrt.lib",
            "mmdevapi.lib",
            "setupapi.lib",
            "propsys.lib"
          ]
        }
      }
    }
  ]
}
