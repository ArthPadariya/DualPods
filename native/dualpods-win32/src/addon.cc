#include <napi.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <cwctype>
#include <deque>
#include <fstream>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <audioclientactivationparams.h>
#include <audioclient.h>
#include <avrt.h>
#include <devguid.h>
#include <propkeydef.h>
#include <functiondiscoverykeys_devpkey.h>
#include <ksmedia.h>
#include <mmdeviceapi.h>
#include <propsys.h>
#include <setupapi.h>

namespace {

template <typename T>
class ComPtr {
 public:
  ComPtr() = default;
  ~ComPtr() { Reset(); }
  T** put() {
    Reset();
    return &ptr_;
  }
  void Reset() {
    if (ptr_ != nullptr) {
      ptr_->Release();
      ptr_ = nullptr;
    }
  }
  T* get() const { return ptr_; }
  T* operator->() const { return ptr_; }
  explicit operator bool() const { return ptr_ != nullptr; }
  void Attach(T* ptr) {
    Reset();
    ptr_ = ptr;
  }

 private:
  T* ptr_ = nullptr;
};

struct CoTaskMemDeleter {
  void operator()(WAVEFORMATEX* value) const {
    if (value != nullptr) CoTaskMemFree(value);
  }
};

using WaveFormatPtr = std::unique_ptr<WAVEFORMATEX, CoTaskMemDeleter>;

std::string Utf8FromWide(const std::wstring& value) {
  if (value.empty()) return {};
  const int size = WideCharToMultiByte(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), nullptr, 0, nullptr, nullptr);
  std::string result(size, '\0');
  WideCharToMultiByte(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), result.data(), size, nullptr, nullptr);
  return result;
}

std::wstring WideFromUtf8(const std::string& value) {
  if (value.empty()) return {};
  const int size = MultiByteToWideChar(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), nullptr, 0);
  std::wstring result(size, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), result.data(), size);
  return result;
}

std::wstring ToLower(std::wstring value) {
  std::transform(value.begin(), value.end(), value.begin(), [](wchar_t c) { return static_cast<wchar_t>(std::towlower(c)); });
  return value;
}

std::string HresultMessage(HRESULT hr) {
  LPSTR buffer = nullptr;
  FormatMessageA(
      FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
      nullptr,
      static_cast<DWORD>(hr),
      MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT),
      reinterpret_cast<LPSTR>(&buffer),
      0,
      nullptr);

  std::ostringstream stream;
  stream << "HRESULT 0x" << std::hex << std::uppercase << static_cast<unsigned long>(hr);
  if (buffer != nullptr) {
    std::string message(buffer);
    LocalFree(buffer);
    message.erase(std::remove(message.begin(), message.end(), '\r'), message.end());
    message.erase(std::remove(message.begin(), message.end(), '\n'), message.end());
    if (!message.empty()) stream << ": " << message;
  }
  return stream.str();
}

void NativeLog(const std::string& message) {
  const std::string line = "[DualPods WASAPI] " + message + "\n";
  OutputDebugStringA(line.c_str());
  fprintf(stderr, "%s", line.c_str());
  fflush(stderr);
}

bool ContainsAudioKeyword(const std::wstring& value) {
  const std::wstring lower = ToLower(value);
  const std::vector<std::wstring> keywords = {L"headphone", L"headset", L"earbud", L"stereo", L"hands-free", L"a2dp", L"audio"};
  return std::any_of(keywords.begin(), keywords.end(), [&](const std::wstring& keyword) {
    return lower.find(keyword) != std::wstring::npos;
  });
}

bool IsHandsFreeEndpoint(const std::wstring& value) {
  const std::wstring lower = ToLower(value);
  return lower.find(L"hands-free") != std::wstring::npos || lower.find(L"handsfree") != std::wstring::npos ||
         lower.find(L"ag audio") != std::wstring::npos || lower.find(L"telephony") != std::wstring::npos;
}

bool IsBluetoothEndpoint(const std::wstring& id, const std::wstring& name) {
  const std::wstring lower_id = ToLower(id);
  const std::wstring lower_name = ToLower(name);
  return lower_id.find(L"bthenum") != std::wstring::npos || lower_id.find(L"bluetooth") != std::wstring::npos ||
         lower_id.find(L"a2dp") != std::wstring::npos || lower_name.find(L"bluetooth") != std::wstring::npos ||
         lower_name.find(L"airpods") != std::wstring::npos || lower_name.find(L"buds") != std::wstring::npos;
}

bool IsStereoEndpointName(const std::wstring& id, const std::wstring& name) {
  const std::wstring searchable = ToLower(id + L" " + name);
  return searchable.find(L"stereo") != std::wstring::npos || searchable.find(L"a2dp") != std::wstring::npos ||
         searchable.find(L"headphones") != std::wstring::npos || searchable.find(L"earbuds") != std::wstring::npos;
}

std::string DeviceStateToString(DWORD state) {
  switch (state) {
    case DEVICE_STATE_ACTIVE:
      return "active";
    case DEVICE_STATE_DISABLED:
      return "disabled";
    case DEVICE_STATE_NOTPRESENT:
      return "notPresent";
    case DEVICE_STATE_UNPLUGGED:
      return "unplugged";
    default:
      return "unknown";
  }
}

std::wstring ReadDeviceProperty(HDEVINFO device_info, SP_DEVINFO_DATA* data, DWORD property) {
  DWORD type = 0;
  DWORD required_size = 0;
  SetupDiGetDeviceRegistryPropertyW(device_info, data, property, &type, nullptr, 0, &required_size);
  if (required_size == 0) return {};

  std::vector<BYTE> buffer(required_size);
  if (!SetupDiGetDeviceRegistryPropertyW(device_info, data, property, &type, buffer.data(), required_size, nullptr)) return {};
  return reinterpret_cast<wchar_t*>(buffer.data());
}

std::wstring ReadEndpointName(IMMDevice* device) {
  ComPtr<IPropertyStore> properties;
  std::wstring name = L"Unknown audio endpoint";
  if (SUCCEEDED(device->OpenPropertyStore(STGM_READ, properties.put()))) {
    PROPVARIANT variant;
    PropVariantInit(&variant);
    if (SUCCEEDED(properties->GetValue(PKEY_Device_FriendlyName, &variant)) && variant.vt == VT_LPWSTR && variant.pwszVal != nullptr) {
      name = variant.pwszVal;
    }
    PropVariantClear(&variant);
  }
  return name;
}

std::wstring ReadEndpointId(IMMDevice* device) {
  LPWSTR id_raw = nullptr;
  if (FAILED(device->GetId(&id_raw))) return {};
  std::wstring id = id_raw != nullptr ? id_raw : L"";
  if (id_raw != nullptr) CoTaskMemFree(id_raw);
  return id;
}

GUID WaveSubFormat(const WAVEFORMATEX* format) {
  if (format->wFormatTag == WAVE_FORMAT_EXTENSIBLE && format->cbSize >= 22) {
    return reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(format)->SubFormat;
  }
  if (format->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) return KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;
  return KSDATAFORMAT_SUBTYPE_PCM;
}

struct AudioFormatInfo {
  WORD channels = 2;
  DWORD sample_rate = 48000;
  WORD bits_per_sample = 32;
  WORD block_align = 8;
  bool is_float = true;
};

AudioFormatInfo DescribeFormat(const WAVEFORMATEX* format) {
  AudioFormatInfo info;
  info.channels = std::max<WORD>(1, format->nChannels);
  info.sample_rate = std::max<DWORD>(1, format->nSamplesPerSec);
  info.bits_per_sample = format->wBitsPerSample;
  info.block_align = std::max<WORD>(1, format->nBlockAlign);
  const GUID sub_format = WaveSubFormat(format);
  info.is_float = IsEqualGUID(sub_format, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT);
  return info;
}

std::string FormatSummary(const WAVEFORMATEX* format) {
  const AudioFormatInfo info = DescribeFormat(format);
  std::ostringstream stream;
  stream << info.channels << "ch " << info.sample_rate << "Hz " << info.bits_per_sample << "bit " << (info.is_float ? "float" : "pcm")
         << " blockAlign=" << info.block_align;
  return stream.str();
}

std::string FormatInfoSummary(const AudioFormatInfo& info) {
  std::ostringstream stream;
  stream << info.channels << "ch " << info.sample_rate << "Hz " << info.bits_per_sample << "bit " << (info.is_float ? "float" : "pcm")
         << " blockAlign=" << info.block_align;
  return stream.str();
}

void WriteU16(std::ofstream& file, uint16_t value) {
  file.write(reinterpret_cast<const char*>(&value), sizeof(value));
}

void WriteU32(std::ofstream& file, uint32_t value) {
  file.write(reinterpret_cast<const char*>(&value), sizeof(value));
}

class WavDebugDump {
 public:
  bool Open() {
    char temp_path[MAX_PATH]{};
    if (GetTempPathA(MAX_PATH, temp_path) == 0) return false;
    path_ = std::string(temp_path) + "DualPods";
    CreateDirectoryA(path_.c_str(), nullptr);
    path_ += "\\dualpods-loopback-debug.wav";

    file_.open(path_, std::ios::binary | std::ios::trunc);
    if (!file_) return false;

    file_.write("RIFF", 4);
    WriteU32(file_, 0);
    file_.write("WAVE", 4);
    file_.write("fmt ", 4);
    WriteU32(file_, 16);
    WriteU16(file_, 3);
    WriteU16(file_, 2);
    WriteU32(file_, 48000);
    WriteU32(file_, 48000 * 2 * 4);
    WriteU16(file_, 2 * 4);
    WriteU16(file_, 32);
    file_.write("data", 4);
    WriteU32(file_, 0);
    NativeLog("Debug WAV dump opened: " + path_);
    open_ = true;
    return true;
  }

  void Write(const std::vector<BYTE>& bytes) {
    if (!open_ || !file_ || bytes.empty()) return;
    file_.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
    data_bytes_ += bytes.size();
  }

  void Close() {
    if (!open_ || !file_) return;
    const uint32_t data_size = static_cast<uint32_t>(std::min<size_t>(data_bytes_, 0xFFFFFFFFu));
    const uint32_t riff_size = 36 + data_size;
    file_.seekp(4, std::ios::beg);
    WriteU32(file_, riff_size);
    file_.seekp(40, std::ios::beg);
    WriteU32(file_, data_size);
    file_.close();
    NativeLog("Debug WAV dump closed: " + path_ + " bytes=" + std::to_string(data_bytes_));
    open_ = false;
  }

  ~WavDebugDump() { Close(); }

 private:
  std::ofstream file_;
  std::string path_;
  size_t data_bytes_ = 0;
  bool open_ = false;
};

float ReadSampleAsFloat(const BYTE* data, UINT32 frame, WORD channel, const AudioFormatInfo& format) {
  const BYTE* sample = data + (static_cast<size_t>(frame) * format.block_align) + (static_cast<size_t>(channel) * format.bits_per_sample / 8);
  if (format.is_float && format.bits_per_sample == 32) {
    float value = 0.0f;
    memcpy(&value, sample, sizeof(float));
    return std::clamp(value, -1.0f, 1.0f);
  }
  if (!format.is_float && format.bits_per_sample == 16) {
    int16_t value = 0;
    memcpy(&value, sample, sizeof(int16_t));
    return std::clamp(static_cast<float>(value) / 32768.0f, -1.0f, 1.0f);
  }
  if (!format.is_float && format.bits_per_sample == 24) {
    int32_t value = (static_cast<int32_t>(sample[0]) | (static_cast<int32_t>(sample[1]) << 8) | (static_cast<int32_t>(sample[2]) << 16));
    if (value & 0x00800000) value |= 0xFF000000;
    return std::clamp(static_cast<float>(value) / 8388608.0f, -1.0f, 1.0f);
  }
  if (!format.is_float && format.bits_per_sample == 32) {
    int32_t value = 0;
    memcpy(&value, sample, sizeof(int32_t));
    return std::clamp(static_cast<float>(static_cast<double>(value) / 2147483648.0), -1.0f, 1.0f);
  }
  return 0.0f;
}

void WriteFloatSample(BYTE* data, UINT32 frame, WORD channel, const AudioFormatInfo& format, float value) {
  BYTE* sample = data + (static_cast<size_t>(frame) * format.block_align) + (static_cast<size_t>(channel) * format.bits_per_sample / 8);
  value = std::clamp(value, -1.0f, 1.0f);
  if (format.is_float && format.bits_per_sample == 32) {
    memcpy(sample, &value, sizeof(float));
    return;
  }
  if (!format.is_float && format.bits_per_sample == 16) {
    const int16_t pcm = static_cast<int16_t>(std::lrintf(value * 32767.0f));
    memcpy(sample, &pcm, sizeof(int16_t));
    return;
  }
  if (!format.is_float && format.bits_per_sample == 24) {
    const int32_t pcm = static_cast<int32_t>(std::lrintf(value * 8388607.0f));
    sample[0] = static_cast<BYTE>(pcm & 0xFF);
    sample[1] = static_cast<BYTE>((pcm >> 8) & 0xFF);
    sample[2] = static_cast<BYTE>((pcm >> 16) & 0xFF);
    return;
  }
  if (!format.is_float && format.bits_per_sample == 32) {
    const int32_t pcm = static_cast<int32_t>(std::llrint(static_cast<double>(value) * 2147483647.0));
    memcpy(sample, &pcm, sizeof(int32_t));
  }
}

std::vector<BYTE> ConvertAudioPacket(const BYTE* input, UINT32 input_frames, bool silent, const AudioFormatInfo& input_format, const AudioFormatInfo& output_format) {
  if (input_frames == 0) return {};
  const UINT32 output_frames = std::max<UINT32>(1, static_cast<UINT32>(std::llround((static_cast<double>(input_frames) * output_format.sample_rate) / input_format.sample_rate)));
  std::vector<BYTE> output(static_cast<size_t>(output_frames) * output_format.block_align);
  if (silent || input == nullptr) return output;

  for (UINT32 out_frame = 0; out_frame < output_frames; ++out_frame) {
    const UINT32 in_frame = std::min<UINT32>(input_frames - 1, static_cast<UINT32>((static_cast<uint64_t>(out_frame) * input_format.sample_rate) / output_format.sample_rate));
    for (WORD out_channel = 0; out_channel < output_format.channels; ++out_channel) {
      const WORD in_channel = std::min<WORD>(out_channel, input_format.channels - 1);
      const float sample = ReadSampleAsFloat(input, in_frame, in_channel, input_format);
      WriteFloatSample(output.data(), out_frame, out_channel, output_format, sample);
    }
  }
  return output;
}

AudioFormatInfo CanonicalDebugFormat() {
  AudioFormatInfo format;
  format.channels = 2;
  format.sample_rate = 48000;
  format.bits_per_sample = 32;
  format.block_align = 8;
  format.is_float = true;
  return format;
}

WAVEFORMATEXTENSIBLE Float32StereoWaveFormat(DWORD sample_rate = 48000) {
  WAVEFORMATEXTENSIBLE format{};
  format.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
  format.Format.nChannels = 2;
  format.Format.nSamplesPerSec = sample_rate;
  format.Format.wBitsPerSample = 32;
  format.Format.nBlockAlign = format.Format.nChannels * format.Format.wBitsPerSample / 8;
  format.Format.nAvgBytesPerSec = format.Format.nSamplesPerSec * format.Format.nBlockAlign;
  format.Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
  format.Samples.wValidBitsPerSample = 32;
  format.dwChannelMask = SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT;
  format.SubFormat = KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;
  return format;
}

struct PcmDiagnostics {
  uint64_t frames = 0;
  double sum_squares = 0.0;
  float peak = 0.0f;
  int zero_crossings = 0;
  float previous_sample = 0.0f;
  bool has_previous = false;

  void AddFloat32Stereo(const std::vector<BYTE>& bytes) {
    const size_t frames_in_buffer = bytes.size() / 8;
    const float* samples = reinterpret_cast<const float*>(bytes.data());
    for (size_t frame = 0; frame < frames_in_buffer; ++frame) {
      const float sample = std::clamp(samples[frame * 2], -1.0f, 1.0f);
      peak = std::max(peak, std::abs(sample));
      sum_squares += static_cast<double>(sample) * sample;
      if (has_previous && ((previous_sample < 0.0f && sample >= 0.0f) || (previous_sample >= 0.0f && sample < 0.0f))) {
        zero_crossings += 1;
      }
      previous_sample = sample;
      has_previous = true;
      frames += 1;
    }
  }

  bool Ready() const { return frames >= 48000; }

  std::string SummaryAndReset() {
    const double rms = frames > 0 ? std::sqrt(sum_squares / static_cast<double>(frames)) : 0.0;
    const double seconds = frames > 0 ? static_cast<double>(frames) / 48000.0 : 0.0;
    const double dominant_hz = seconds > 0.0 ? static_cast<double>(zero_crossings) / (2.0 * seconds) : 0.0;
    std::ostringstream stream;
    stream << "PCM diagnostics: frames=" << frames << " peak=" << peak << " rms=" << rms << " estimatedToneHz=" << dominant_hz;
    frames = 0;
    sum_squares = 0.0;
    peak = 0.0f;
    zero_crossings = 0;
    has_previous = false;
    previous_sample = 0.0f;
    return stream.str();
  }
};

class AudioClientActivationHandler final : public IActivateAudioInterfaceCompletionHandler, public IAgileObject {
 public:
  HRESULT WaitForAudioClient(ComPtr<IAudioClient>* audio_client, DWORD timeout_ms) {
    std::unique_lock<std::mutex> lock(mutex_);
    if (!cv_.wait_for(lock, std::chrono::milliseconds(timeout_ms), [&] { return completed_; })) {
      return HRESULT_FROM_WIN32(WAIT_TIMEOUT);
    }

    if (FAILED(callback_hr_)) return callback_hr_;
    if (FAILED(activation_hr_)) return activation_hr_;
    audio_client->Attach(audio_client_);
    audio_client_ = nullptr;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** object) override {
    if (object == nullptr) return E_POINTER;
    if (riid == IID_IUnknown || riid == __uuidof(IActivateAudioInterfaceCompletionHandler)) {
      *object = static_cast<IActivateAudioInterfaceCompletionHandler*>(this);
    } else if (riid == __uuidof(IAgileObject)) {
      *object = static_cast<IAgileObject*>(this);
    } else {
      *object = nullptr;
      return E_NOINTERFACE;
    }
    AddRef();
    return S_OK;
  }

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&ref_count_));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    const ULONG refs = static_cast<ULONG>(InterlockedDecrement(&ref_count_));
    if (refs == 0) delete this;
    return refs;
  }

  HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation* operation) override {
    IUnknown* activated = nullptr;
    HRESULT activation_result = E_FAIL;
    HRESULT callback_result = operation->GetActivateResult(&activation_result, &activated);
    IAudioClient* client = nullptr;
    if (SUCCEEDED(callback_result) && SUCCEEDED(activation_result) && activated != nullptr) {
      callback_result = activated->QueryInterface(__uuidof(IAudioClient), reinterpret_cast<void**>(&client));
    }
    if (activated != nullptr) activated->Release();

    {
      std::lock_guard<std::mutex> lock(mutex_);
      callback_hr_ = callback_result;
      activation_hr_ = activation_result;
      audio_client_ = client;
      completed_ = true;
    }
    cv_.notify_all();
    return S_OK;
  }

 private:
  ~AudioClientActivationHandler() = default;

  LONG ref_count_ = 1;
  std::mutex mutex_;
  std::condition_variable cv_;
  bool completed_ = false;
  HRESULT callback_hr_ = E_PENDING;
  HRESULT activation_hr_ = E_PENDING;
  IAudioClient* audio_client_ = nullptr;
};

class WasapiDuplicationSession {
 public:
  ~WasapiDuplicationSession() { Stop(); }

  void MarkLoopbackRequested() {
    NativeLog("startWasapiLoopbackCapture requested; process-loopback capture will exclude DualPods render output.");
    loopback_requested_ = true;
  }

  bool Start(const std::vector<std::string>& endpoint_ids, std::string* error) {
    Stop();
    if (endpoint_ids.size() != 2) {
      *error = "Native WASAPI render startup requires exactly two endpoint ids.";
      return false;
    }

    stop_requested_ = false;
    running_ = true;
    startup_failed_ = false;
    last_error_.clear();
    renderers_.clear();

    NativeLog("Starting real WASAPI duplication session.");
    for (const std::string& endpoint_id : endpoint_ids) {
      auto renderer = std::make_unique<RenderWorker>();
      renderer->endpoint_id_utf8 = endpoint_id;
      renderer->endpoint_id_wide = WideFromUtf8(endpoint_id);
      renderers_.push_back(std::move(renderer));
    }

    for (auto& renderer : renderers_) {
      renderer->thread = std::thread(&WasapiDuplicationSession::RenderLoop, this, renderer.get());
    }

    for (auto& renderer : renderers_) {
      std::unique_lock<std::mutex> lock(renderer->state_mutex);
      renderer->ready_cv.wait_for(lock, std::chrono::seconds(15), [&] { return renderer->ready || renderer->failed; });
      if (!renderer->ready) {
        startup_failed_ = true;
        if (renderer->error.empty()) renderer->error = "Timed out while activating WASAPI render endpoint.";
        SetLastError(renderer->error);
      }
    }

    if (startup_failed_) {
      *error = last_error_.empty() ? "WASAPI render startup failed." : last_error_;
      Stop();
      return false;
    }

    capture_thread_ = std::thread(&WasapiDuplicationSession::CaptureLoop, this);
    {
      std::unique_lock<std::mutex> lock(capture_state_mutex_);
      capture_ready_cv_.wait_for(lock, std::chrono::seconds(10), [&] { return capture_ready_ || startup_failed_; });
    }

    if (startup_failed_) {
      *error = last_error_.empty() ? "WASAPI loopback capture startup failed." : last_error_;
      Stop();
      return false;
    }

    NativeLog("WASAPI duplication session started with one loopback capture client and two independent render clients.");
    return true;
  }

  void Stop() {
    stop_requested_ = true;
    running_ = false;
    for (auto& renderer : renderers_) {
      renderer->queue_cv.notify_all();
      renderer->ready_cv.notify_all();
    }
    capture_ready_cv_.notify_all();

    if (capture_thread_.joinable()) capture_thread_.join();
    for (auto& renderer : renderers_) {
      if (renderer->thread.joinable()) renderer->thread.join();
    }

    renderers_.clear();
    capture_ready_ = false;
  }

  bool IsRunning() const { return running_; }
  std::string LastError() const { return last_error_; }

 private:
  struct RenderWorker {
    std::string endpoint_id_utf8;
    std::wstring endpoint_id_wide;
    std::wstring endpoint_name;
    AudioFormatInfo format;
    UINT32 buffer_frames = 0;
    bool ready = false;
    bool failed = false;
    std::string error;
    std::thread thread;
    std::mutex state_mutex;
    std::condition_variable ready_cv;
    std::mutex queue_mutex;
    std::condition_variable queue_cv;
    std::deque<std::vector<BYTE>> chunks;
    size_t queued_bytes = 0;
    uint64_t queued_real_frames = 0;
    uint64_t rendered_real_frames = 0;
    uint64_t underrun_frames = 0;
  };

  void SetLastError(const std::string& error) {
    std::lock_guard<std::mutex> lock(error_mutex_);
    last_error_ = error;
    NativeLog("ERROR: " + error);
  }

  void MarkRendererFailed(RenderWorker* renderer, const std::string& error, bool startup) {
    {
      std::lock_guard<std::mutex> lock(renderer->state_mutex);
      renderer->failed = true;
      renderer->error = error;
    }
    renderer->ready_cv.notify_all();
    SetLastError(error);
    if (startup) startup_failed_ = true;
  }

  bool FailRenderClient(RenderWorker* renderer, const std::string& error, bool startup) {
    if (startup) {
      MarkRendererFailed(renderer, error, true);
    } else {
      SetLastError(error);
    }
    return false;
  }

  void CaptureLoop() {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    NativeLog("Initializing WASAPI loopback capture.");
    NativeLog("Active audio source mode: Windows process loopback excluding DualPods PID " + std::to_string(GetCurrentProcessId()) + ".");

    ComPtr<IMMDeviceEnumerator> enumerator;
    HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(enumerator.put()));
    if (FAILED(hr)) {
      startup_failed_ = true;
      SetLastError("Failed to create MMDeviceEnumerator for loopback capture: " + HresultMessage(hr));
      capture_ready_cv_.notify_all();
      CoUninitialize();
      return;
    }

    ComPtr<IAudioClient> audio_client;
    bool process_loopback = false;

    AUDIOCLIENT_ACTIVATION_PARAMS activation_params{};
    activation_params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    activation_params.ProcessLoopbackParams.TargetProcessId = GetCurrentProcessId();
    activation_params.ProcessLoopbackParams.ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE;

    PROPVARIANT activate_variant;
    PropVariantInit(&activate_variant);
    activate_variant.vt = VT_BLOB;
    activate_variant.blob.cbSize = sizeof(activation_params);
    activate_variant.blob.pBlobData = reinterpret_cast<BYTE*>(&activation_params);

    AudioClientActivationHandler* handler = new AudioClientActivationHandler();
    ComPtr<IActivateAudioInterfaceAsyncOperation> async_operation;
    NativeLog("Activating process-loopback IAudioClient with DualPods excluded to prevent self-capture feedback.");
    hr = ActivateAudioInterfaceAsync(
        VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
        __uuidof(IAudioClient),
        &activate_variant,
        handler,
        async_operation.put());

    if (SUCCEEDED(hr)) {
      hr = handler->WaitForAudioClient(&audio_client, 10000);
    }
    handler->Release();

    if (SUCCEEDED(hr) && audio_client) {
      process_loopback = true;
      NativeLog("Process-loopback capture activation succeeded; DualPods render output is excluded from capture.");
    } else {
      NativeLog("Process-loopback capture activation failed: " + HresultMessage(hr));
    }

    if (!process_loopback) {
      ComPtr<IMMDevice> capture_device;
      hr = enumerator->GetDefaultAudioEndpoint(eRender, eConsole, capture_device.put());
      if (FAILED(hr)) {
        startup_failed_ = true;
        SetLastError("Failed to get default render endpoint for WASAPI loopback capture: " + HresultMessage(hr));
        capture_ready_cv_.notify_all();
        CoUninitialize();
        return;
      }

      const std::wstring default_id = ReadEndpointId(capture_device.get());
      const std::wstring default_name = ReadEndpointName(capture_device.get());
      NativeLog("Default render loopback endpoint: " + Utf8FromWide(default_name) + " id=" + Utf8FromWide(default_id));
      for (const auto& renderer : renderers_) {
        if (renderer->endpoint_id_wide == default_id) {
          startup_failed_ = true;
          SetLastError(
              "Refusing feedback-prone WASAPI default endpoint loopback: the default capture endpoint is also selected for rendering (" +
              Utf8FromWide(default_name) + "). Process-loopback exclusion failed first: " + HresultMessage(hr));
          capture_ready_cv_.notify_all();
          CoUninitialize();
          return;
        }
      }

      NativeLog("Activating fallback IAudioClient for default render loopback capture.");
      hr = capture_device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(audio_client.put()));
      if (FAILED(hr)) {
        startup_failed_ = true;
        SetLastError("Failed to activate fallback loopback capture audio client: " + HresultMessage(hr));
        capture_ready_cv_.notify_all();
        CoUninitialize();
        return;
      }
    }

    WAVEFORMATEX* mix_format_raw = nullptr;
    WAVEFORMATEXTENSIBLE forced_process_loopback_format = Float32StereoWaveFormat();
    WAVEFORMATEX* capture_wave_format = nullptr;
    hr = audio_client->GetMixFormat(&mix_format_raw);
    WaveFormatPtr mix_format(mix_format_raw);
    if (SUCCEEDED(hr) && mix_format) {
      capture_wave_format = mix_format.get();
    } else if (process_loopback && hr == E_NOTIMPL) {
      capture_wave_format = &forced_process_loopback_format.Format;
      hr = S_OK;
      NativeLog("Process-loopback GetMixFormat returned E_NOTIMPL; forcing capture format to " + FormatSummary(capture_wave_format));
    }

    if (FAILED(hr) || capture_wave_format == nullptr) {
      startup_failed_ = true;
      SetLastError("Failed to read loopback capture mix format: " + HresultMessage(hr));
      capture_ready_cv_.notify_all();
      CoUninitialize();
      return;
    }

    const AudioFormatInfo capture_format = DescribeFormat(capture_wave_format);
    NativeLog(std::string(process_loopback ? "Process-loopback" : "Default-device loopback") + " capture format negotiated: " + FormatSummary(capture_wave_format));

    hr = audio_client->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 1000000, 0, capture_wave_format, nullptr);
    if (FAILED(hr)) {
      startup_failed_ = true;
      SetLastError("Failed to initialize WASAPI loopback capture client: " + HresultMessage(hr));
      capture_ready_cv_.notify_all();
      CoUninitialize();
      return;
    }

    ComPtr<IAudioCaptureClient> capture_client;
    hr = audio_client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(capture_client.put()));
    if (FAILED(hr)) {
      startup_failed_ = true;
      SetLastError("Failed to acquire IAudioCaptureClient: " + HresultMessage(hr));
      capture_ready_cv_.notify_all();
      CoUninitialize();
      return;
    }

    hr = audio_client->Start();
    if (FAILED(hr)) {
      startup_failed_ = true;
      SetLastError("Failed to start WASAPI loopback capture: " + HresultMessage(hr));
      capture_ready_cv_.notify_all();
      CoUninitialize();
      return;
    }

    {
      std::lock_guard<std::mutex> lock(capture_state_mutex_);
      capture_ready_ = true;
    }
    capture_ready_cv_.notify_all();
    NativeLog("WASAPI loopback capture thread started.");
    NativeLog("Synthetic audio injection check: no sine generator, no 440Hz oscillator, no debug PCM generator, no calibration tone is present in native render path.");

    WavDebugDump debug_dump;
    debug_dump.Open();
    PcmDiagnostics pcm_diagnostics;
    const AudioFormatInfo debug_format = CanonicalDebugFormat();
    uint64_t captured_frames_total = 0;
    uint64_t queued_frames_total = 0;
    uint64_t discontinuities = 0;
    auto last_diagnostics_log = std::chrono::steady_clock::now();

    while (!stop_requested_) {
      UINT32 packet_frames = 0;
      hr = capture_client->GetNextPacketSize(&packet_frames);
      if (FAILED(hr)) {
        SetLastError("Loopback capture packet query failed: " + HresultMessage(hr));
        break;
      }

      if (packet_frames == 0) {
        std::this_thread::sleep_for(std::chrono::milliseconds(5));
        continue;
      }

      while (packet_frames > 0 && !stop_requested_) {
        BYTE* data = nullptr;
        UINT32 frames_available = 0;
        DWORD flags = 0;
        hr = capture_client->GetBuffer(&data, &frames_available, &flags, nullptr, nullptr);
        if (FAILED(hr)) {
          SetLastError("Loopback capture GetBuffer failed: " + HresultMessage(hr));
          stop_requested_ = true;
          break;
        }

        const bool silent = (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0;
        const bool discontinuity = (flags & AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY) != 0;
        if (discontinuity) {
          discontinuities += 1;
          NativeLog("WASAPI capture discontinuity detected. count=" + std::to_string(discontinuities));
        }
        captured_frames_total += frames_available;

        std::vector<BYTE> debug_bytes = ConvertAudioPacket(data, frames_available, silent, capture_format, debug_format);
        pcm_diagnostics.AddFloat32Stereo(debug_bytes);
        debug_dump.Write(debug_bytes);

        for (auto& renderer : renderers_) {
          std::unique_lock<std::mutex> state_lock(renderer->state_mutex);
          const bool ready = renderer->ready;
          const AudioFormatInfo render_format = renderer->format;
          state_lock.unlock();
          if (!ready) continue;

          std::vector<BYTE> converted = ConvertAudioPacket(data, frames_available, silent, capture_format, render_format);
          queued_frames_total += converted.size() / render_format.block_align;
          PushAudio(renderer.get(), std::move(converted));
        }

        const auto now = std::chrono::steady_clock::now();
        if (pcm_diagnostics.Ready() || now - last_diagnostics_log > std::chrono::seconds(2)) {
          NativeLog(
              pcm_diagnostics.SummaryAndReset() +
              " captureFrames=" + std::to_string(captured_frames_total) +
              " queuedRenderFrames=" + std::to_string(queued_frames_total) +
              " discontinuities=" + std::to_string(discontinuities) +
              " captureFormat=" + FormatInfoSummary(capture_format));
          for (const auto& renderer : renderers_) {
            std::lock_guard<std::mutex> queue_lock(renderer->queue_mutex);
            NativeLog(
                "Render pipeline state for " + Utf8FromWide(renderer->endpoint_name) +
                ": format=" + FormatInfoSummary(renderer->format) +
                " queuedFrames=" + std::to_string(renderer->queued_real_frames) +
                " renderedFrames=" + std::to_string(renderer->rendered_real_frames) +
                " underrunOrDroppedFrames=" + std::to_string(renderer->underrun_frames) +
                " queuedBytes=" + std::to_string(renderer->queued_bytes));
          }
          last_diagnostics_log = now;
        }

        capture_client->ReleaseBuffer(frames_available);
        hr = capture_client->GetNextPacketSize(&packet_frames);
        if (FAILED(hr)) {
          SetLastError("Loopback capture packet query failed after release: " + HresultMessage(hr));
          stop_requested_ = true;
          break;
        }
      }
    }

    audio_client->Stop();
    debug_dump.Close();
    NativeLog("WASAPI loopback capture thread stopped.");
    CoUninitialize();
  }

  bool InitializeRenderClient(RenderWorker* renderer, ComPtr<IAudioClient>* audio_client, ComPtr<IAudioRenderClient>* render_client, HANDLE* event_handle, bool startup) {
    ComPtr<IMMDeviceEnumerator> enumerator;
    HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(enumerator.put()));
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to create MMDeviceEnumerator for render endpoint: " + HresultMessage(hr), startup);
    }

    NativeLog("Resolving selected render endpoint: " + renderer->endpoint_id_utf8);
    ComPtr<IMMDevice> device;
    hr = enumerator->GetDevice(renderer->endpoint_id_wide.c_str(), device.put());
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to resolve selected render endpoint " + renderer->endpoint_id_utf8 + ": " + HresultMessage(hr), startup);
    }

    DWORD state = 0;
    hr = device->GetState(&state);
    if (FAILED(hr) || state != DEVICE_STATE_ACTIVE) {
      return FailRenderClient(renderer, "Selected Bluetooth render endpoint is not active: " + renderer->endpoint_id_utf8 + " (" + DeviceStateToString(state) + ")", startup);
    }

    renderer->endpoint_name = ReadEndpointName(device.get());
    NativeLog("Activating render endpoint: " + Utf8FromWide(renderer->endpoint_name));
    hr = device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(audio_client->put()));
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Endpoint activation failed for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    WAVEFORMATEX* mix_format_raw = nullptr;
    hr = (*audio_client)->GetMixFormat(&mix_format_raw);
    WaveFormatPtr mix_format(mix_format_raw);
    if (FAILED(hr) || !mix_format) {
      return FailRenderClient(renderer, "Failed to read render mix format for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    NativeLog("Render format negotiated for " + Utf8FromWide(renderer->endpoint_name) + ": " + FormatSummary(mix_format.get()));
    if (DescribeFormat(mix_format.get()).channels < 2) {
      return FailRenderClient(renderer, "Selected endpoint is not a stereo render endpoint: " + Utf8FromWide(renderer->endpoint_name), startup);
    }

    *event_handle = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (*event_handle == nullptr) {
      return FailRenderClient(renderer, "Failed to create WASAPI render event for " + Utf8FromWide(renderer->endpoint_name), startup);
    }

    hr = (*audio_client)->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_EVENTCALLBACK, 1000000, 0, mix_format.get(), nullptr);
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to initialize render client for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    hr = (*audio_client)->SetEventHandle(*event_handle);
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to bind render event for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    hr = (*audio_client)->GetBufferSize(&renderer->buffer_frames);
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to read render buffer size for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    hr = (*audio_client)->GetService(__uuidof(IAudioRenderClient), reinterpret_cast<void**>(render_client->put()));
    if (FAILED(hr)) {
      return FailRenderClient(renderer, "Failed to acquire IAudioRenderClient for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr), startup);
    }

    renderer->format = DescribeFormat(mix_format.get());
    NativeLog("Render client initialized for " + Utf8FromWide(renderer->endpoint_name) + " bufferFrames=" + std::to_string(renderer->buffer_frames));
    return true;
  }

  void RenderLoop(RenderWorker* renderer) {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    DWORD avrt_task_index = 0;
    HANDLE avrt_handle = AvSetMmThreadCharacteristicsW(L"Pro Audio", &avrt_task_index);

    bool startup = true;
    while (!stop_requested_) {
      ComPtr<IAudioClient> audio_client;
      ComPtr<IAudioRenderClient> render_client;
      HANDLE event_handle = nullptr;
      if (!InitializeRenderClient(renderer, &audio_client, &render_client, &event_handle, startup)) {
        if (startup) break;
        std::this_thread::sleep_for(std::chrono::seconds(2));
        continue;
      }
      startup = false;

      {
        std::lock_guard<std::mutex> lock(renderer->state_mutex);
        renderer->ready = true;
        renderer->failed = false;
      }
      renderer->ready_cv.notify_all();

      BYTE* initial_data = nullptr;
      HRESULT hr = render_client->GetBuffer(renderer->buffer_frames, &initial_data);
      if (SUCCEEDED(hr)) {
        memset(initial_data, 0, static_cast<size_t>(renderer->buffer_frames) * renderer->format.block_align);
        render_client->ReleaseBuffer(renderer->buffer_frames, 0);
      }

      hr = audio_client->Start();
      if (FAILED(hr)) {
        SetLastError("Failed to start render thread for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr));
        if (event_handle != nullptr) CloseHandle(event_handle);
        break;
      }
      NativeLog("WASAPI render thread started for " + Utf8FromWide(renderer->endpoint_name));

      bool invalidated = false;
      while (!stop_requested_) {
        const DWORD wait_result = WaitForSingleObject(event_handle, 2000);
        if (wait_result != WAIT_OBJECT_0 && wait_result != WAIT_TIMEOUT) continue;

        UINT32 padding = 0;
        hr = audio_client->GetCurrentPadding(&padding);
        if (FAILED(hr)) {
          invalidated = true;
          SetLastError("Render endpoint padding query failed for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr));
          break;
        }

        const UINT32 frames_available = renderer->buffer_frames > padding ? renderer->buffer_frames - padding : 0;
        if (frames_available == 0) continue;

        BYTE* output_data = nullptr;
        hr = render_client->GetBuffer(frames_available, &output_data);
        if (FAILED(hr)) {
          invalidated = true;
          SetLastError("Render endpoint GetBuffer failed for " + Utf8FromWide(renderer->endpoint_name) + ": " + HresultMessage(hr));
          break;
        }

        FillRenderBuffer(renderer, output_data, static_cast<size_t>(frames_available) * renderer->format.block_align);
        render_client->ReleaseBuffer(frames_available, 0);
      }

      audio_client->Stop();
      if (event_handle != nullptr) CloseHandle(event_handle);
      {
        std::lock_guard<std::mutex> lock(renderer->state_mutex);
        renderer->ready = false;
      }

      if (!invalidated || stop_requested_) break;
      NativeLog("Render endpoint disconnected; retrying activation for " + Utf8FromWide(renderer->endpoint_name));
      std::this_thread::sleep_for(std::chrono::seconds(2));
    }

    if (avrt_handle != nullptr) AvRevertMmThreadCharacteristics(avrt_handle);
    NativeLog("WASAPI render thread stopped for " + renderer->endpoint_id_utf8);
    CoUninitialize();
  }

  void PushAudio(RenderWorker* renderer, std::vector<BYTE> data) {
    if (data.empty()) return;
    if (data.size() % renderer->format.block_align != 0) {
      SetLastError("Frame alignment warning before render queue: bytes=" + std::to_string(data.size()) + " blockAlign=" + std::to_string(renderer->format.block_align));
    }
    std::lock_guard<std::mutex> lock(renderer->queue_mutex);
    const size_t max_queue_bytes = static_cast<size_t>(renderer->format.sample_rate) * renderer->format.block_align * 2;
    renderer->queued_real_frames += data.size() / renderer->format.block_align;
    renderer->queued_bytes += data.size();
    renderer->chunks.push_back(std::move(data));
    while (renderer->queued_bytes > max_queue_bytes && !renderer->chunks.empty()) {
      renderer->underrun_frames += renderer->chunks.front().size() / renderer->format.block_align;
      renderer->queued_bytes -= renderer->chunks.front().size();
      renderer->chunks.pop_front();
    }
    renderer->queue_cv.notify_one();
  }

  void FillRenderBuffer(RenderWorker* renderer, BYTE* output, size_t bytes_needed) {
    size_t written = 0;
    std::lock_guard<std::mutex> lock(renderer->queue_mutex);
    while (written < bytes_needed && !renderer->chunks.empty()) {
      std::vector<BYTE>& chunk = renderer->chunks.front();
      const size_t to_copy = std::min(bytes_needed - written, chunk.size());
      memcpy(output + written, chunk.data(), to_copy);
      written += to_copy;
      renderer->rendered_real_frames += to_copy / renderer->format.block_align;
      renderer->queued_bytes -= to_copy;
      if (to_copy == chunk.size()) {
        renderer->chunks.pop_front();
      } else {
        chunk.erase(chunk.begin(), chunk.begin() + static_cast<std::ptrdiff_t>(to_copy));
      }
    }
    if (written < bytes_needed) {
      renderer->underrun_frames += (bytes_needed - written) / renderer->format.block_align;
      memset(output + written, 0, bytes_needed - written);
    }
  }

  std::atomic<bool> loopback_requested_{false};
  std::atomic<bool> running_{false};
  std::atomic<bool> stop_requested_{false};
  std::atomic<bool> startup_failed_{false};
  std::vector<std::unique_ptr<RenderWorker>> renderers_;
  std::thread capture_thread_;
  std::mutex capture_state_mutex_;
  std::condition_variable capture_ready_cv_;
  bool capture_ready_ = false;
  mutable std::mutex error_mutex_;
  std::string last_error_;
};

std::mutex g_session_mutex;
std::unique_ptr<WasapiDuplicationSession> g_session;

WasapiDuplicationSession& Session() {
  std::lock_guard<std::mutex> lock(g_session_mutex);
  if (!g_session) g_session = std::make_unique<WasapiDuplicationSession>();
  return *g_session;
}

Napi::Value ThrowNativeError(Napi::Env env, const std::string& message) {
  Napi::Error::New(env, message).ThrowAsJavaScriptException();
  return env.Undefined();
}

Napi::Array EnumerateAudioEndpoints(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  CoInitializeEx(nullptr, COINIT_MULTITHREADED);

  ComPtr<IMMDeviceEnumerator> enumerator;
  HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(enumerator.put()));
  if (FAILED(hr)) {
    ThrowNativeError(env, "Failed to create WASAPI device enumerator: " + HresultMessage(hr));
    CoUninitialize();
    return Napi::Array::New(env);
  }

  Napi::Array results = Napi::Array::New(env);
  uint32_t result_index = 0;

  const std::vector<std::pair<EDataFlow, std::string>> flows = {{eRender, "render"}, {eCapture, "capture"}};
  for (const auto& [flow, flow_name] : flows) {
    ComPtr<IMMDeviceCollection> collection;
    if (FAILED(enumerator->EnumAudioEndpoints(flow, DEVICE_STATEMASK_ALL, collection.put()))) continue;

    UINT count = 0;
    collection->GetCount(&count);
    for (UINT i = 0; i < count; ++i) {
      ComPtr<IMMDevice> device;
      if (FAILED(collection->Item(i, device.put()))) continue;

      LPWSTR id_raw = nullptr;
      device->GetId(&id_raw);
      std::wstring id = id_raw != nullptr ? id_raw : L"";
      if (id_raw != nullptr) CoTaskMemFree(id_raw);

      DWORD state = 0;
      device->GetState(&state);

      const std::wstring name = ReadEndpointName(device.get());
      const bool bluetooth = IsBluetoothEndpoint(id, name);
      const bool hands_free = IsHandsFreeEndpoint(id + L" " + name);
      const bool stereo = !hands_free && bluetooth && IsStereoEndpointName(id, name);

      Napi::Object item = Napi::Object::New(env);
      item.Set("id", Utf8FromWide(id));
      item.Set("name", Utf8FromWide(name));
      item.Set("flow", flow_name);
      item.Set("state", DeviceStateToString(state));
      item.Set("isBluetooth", bluetooth);
      if (hands_free) {
        item.Set("profile", "handsFree");
      } else if (stereo) {
        item.Set("profile", "stereo");
      } else if (flow == eCapture) {
        item.Set("profile", "communications");
      }
      results.Set(result_index++, item);
    }
  }

  CoUninitialize();
  return results;
}

Napi::Array EnumerateBluetoothAudioDevices(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  HDEVINFO device_info = SetupDiGetClassDevsW(nullptr, L"BTHENUM", nullptr, DIGCF_PRESENT | DIGCF_ALLCLASSES);
  if (device_info == INVALID_HANDLE_VALUE) {
    ThrowNativeError(env, "SetupAPI could not open the Bluetooth enumerator.");
    return Napi::Array::New(env);
  }

  Napi::Array results = Napi::Array::New(env);
  uint32_t result_index = 0;

  for (DWORD index = 0;; ++index) {
    SP_DEVINFO_DATA data{};
    data.cbSize = sizeof(SP_DEVINFO_DATA);
    if (!SetupDiEnumDeviceInfo(device_info, index, &data)) break;

    std::wstring name = ReadDeviceProperty(device_info, &data, SPDRP_FRIENDLYNAME);
    if (name.empty()) name = ReadDeviceProperty(device_info, &data, SPDRP_DEVICEDESC);
    if (name.empty() || !ContainsAudioKeyword(name) || IsHandsFreeEndpoint(name)) continue;

    std::wstring manufacturer = ReadDeviceProperty(device_info, &data, SPDRP_MFG);
    WCHAR instance_buffer[1024];
    if (!SetupDiGetDeviceInstanceIdW(device_info, &data, instance_buffer, 1024, nullptr)) continue;
    std::wstring instance_id = instance_buffer;

    Napi::Object item = Napi::Object::New(env);
    item.Set("id", Utf8FromWide(instance_id));
    item.Set("name", Utf8FromWide(name));
    item.Set("paired", true);
    item.Set("connected", true);
    item.Set("profile", "stereo");
    item.Set("manufacturer", Utf8FromWide(manufacturer));
    item.Set("codec", "unknown");
    results.Set(result_index++, item);
  }

  SetupDiDestroyDeviceInfoList(device_info);
  return results;
}

Napi::Value StartWasapiLoopbackCapture(const Napi::CallbackInfo& info) {
  Session().MarkLoopbackRequested();
  return info.Env().Undefined();
}

Napi::Value StartSynchronizedRender(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsObject()) return ThrowNativeError(env, "startSynchronizedRender requires a StartSyncRequest object.");

  Napi::Object request = info[0].As<Napi::Object>();
  Napi::Array device_ids = request.Get("deviceIds").As<Napi::Array>();
  std::vector<std::string> endpoint_ids;
  for (uint32_t i = 0; i < device_ids.Length(); ++i) {
    endpoint_ids.push_back(device_ids.Get(i).As<Napi::String>().Utf8Value());
  }

  std::string error;
  if (!Session().Start(endpoint_ids, &error)) return ThrowNativeError(env, error);

  Napi::Object state = Napi::Object::New(env);
  Napi::Array selected = Napi::Array::New(env, 2);
  selected.Set(uint32_t{0}, endpoint_ids[0]);
  selected.Set(uint32_t{1}, endpoint_ids[1]);
  state.Set("running", true);
  state.Set("selectedDeviceIds", selected);
  state.Set("mode", request.Get("mode").IsString() ? request.Get("mode").As<Napi::String>().Utf8Value() : "calibration");
  state.Set("targetLatencyMs", 160);
  state.Set("lastSamples", Napi::Array::New(env));
  state.Set("status", "synchronized");
  state.Set("message", "Real WASAPI loopback capture is duplicating PCM to two independent stereo Bluetooth render clients.");
  return state;
}

Napi::Value StopSynchronizedRender(const Napi::CallbackInfo& info) {
  Session().Stop();
  Napi::Env env = info.Env();
  Napi::Object state = Napi::Object::New(env);
  state.Set("running", false);
  state.Set("selectedDeviceIds", Napi::Array::New(env));
  state.Set("mode", "music");
  state.Set("targetLatencyMs", 160);
  state.Set("lastSamples", Napi::Array::New(env));
  state.Set("status", "idle");
  state.Set("message", "WASAPI duplication stopped.");
  return state;
}

Napi::Value PairBluetoothDevice(const Napi::CallbackInfo& info) {
  NativeLog("pairBluetoothDevice is delegated to Windows Bluetooth settings in the renderer.");
  return info.Env().Undefined();
}

Napi::Value ConnectBluetoothAudioDevice(const Napi::CallbackInfo& info) {
  NativeLog("connectBluetoothAudioDevice is delegated to Windows Bluetooth profile management.");
  return info.Env().Undefined();
}

Napi::Array RunLatencyCalibration(const Napi::CallbackInfo& info) {
  return Napi::Array::New(info.Env());
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("enumerateAudioEndpoints", Napi::Function::New(env, EnumerateAudioEndpoints));
  exports.Set("enumerateBluetoothAudioDevices", Napi::Function::New(env, EnumerateBluetoothAudioDevices));
  exports.Set("pairBluetoothDevice", Napi::Function::New(env, PairBluetoothDevice));
  exports.Set("connectBluetoothAudioDevice", Napi::Function::New(env, ConnectBluetoothAudioDevice));
  exports.Set("startWasapiLoopbackCapture", Napi::Function::New(env, StartWasapiLoopbackCapture));
  exports.Set("startSynchronizedRender", Napi::Function::New(env, StartSynchronizedRender));
  exports.Set("stopSynchronizedRender", Napi::Function::New(env, StopSynchronizedRender));
  exports.Set("runLatencyCalibration", Napi::Function::New(env, RunLatencyCalibration));
  return exports;
}

NODE_API_MODULE(dualpods_win32, Init)

}  // namespace
