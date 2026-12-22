cmake_minimum_required(VERSION 3.20)
set(CMAKE_SYSTEM_NAME Generic)
set(CMAKE_SYSTEM_PROCESSOR cortex-m33)
project(frdm_mcxa156_hil LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS ON)

option(CXXRTL_INCLUDE_DIR "Path to Yosys CXXRTL headers (dat/include/backends/cxxrtl/runtime)" "")

add_executable(frdm_mcxa156_hil.elf
    src/main.cpp
)

target_compile_definitions(frdm_mcxa156_hil.elf PRIVATE
    CXXRTL_INCLUDE_CAPI_IMPL
    FRDM_MCXA156_TARGET=1
)

target_include_directories(frdm_mcxa156_hil.elf PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if(CXXRTL_INCLUDE_DIR AND EXISTS "${CXXRTL_INCLUDE_DIR}/cxxrtl/cxxrtl.h")
    target_include_directories(frdm_mcxa156_hil.elf PRIVATE "${CXXRTL_INCLUDE_DIR}")
else()
    target_include_directories(frdm_mcxa156_hil.elf PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/cmake_stubs")
endif()

target_compile_options(frdm_mcxa156_hil.elf PRIVATE
    -mcpu=cortex-m33
    -mthumb
    -mfpu=fpv5-sp-d16
    -mfloat-abi=hard
    -O2
    -Wall
    -Wextra
    -ffunction-sections
    -fdata-sections
)

target_link_options(frdm_mcxa156_hil.elf PRIVATE
    -mcpu=cortex-m33
    -mthumb
    -mfpu=fpv5-sp-d16
    -mfloat-abi=hard
    --specs=nano.specs
    --specs=nosys.specs
    -Wl,--gc-sections
    -T${CMAKE_CURRENT_SOURCE_DIR}/mcxa156.ld
)
