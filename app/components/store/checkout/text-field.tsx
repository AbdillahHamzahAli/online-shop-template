import { Field, FieldError, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";

type TextFieldProps = React.ComponentProps<"input"> & {
  name: string;
  label: string;
  errors: Record<string, string[]>;
  isLong?: boolean;
};

export function TextField(props: TextFieldProps) {
  const { name, label, errors, isLong, ...inputProps } = props;
  const [error] = errors[name] ?? [];
  const errorId = `${name}-error`;
  const shared = {
    id: name,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  };
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      {isLong ? (
        <Textarea
          {...shared}
          autoComplete={inputProps.autoComplete}
          maxLength={inputProps.maxLength}
          className="min-h-20 md:text-base"
        />
      ) : (
        <Input {...inputProps} {...shared} className="h-11 md:text-base" />
      )}
      <FieldError id={errorId}>{error}</FieldError>
    </Field>
  );
}
